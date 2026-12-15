import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('.', import.meta.url));
const state = join(dir, '.state');
const ports = { staging: 18080, production: 18081 };
const services = ['backend', 'frontend'];
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const historyPath = target => join(state, target + '.json');
const history = target => existsSync(historyPath(target)) ? read(historyPath(target)) : {};
const secret = () => randomBytes(32).toString('hex');

function docker(args, env = process.env, stdout = 'inherit') {
  return execFileSync('docker', args, {
    cwd: dir, env, encoding: 'utf8', stdio: ['ignore', stdout, 'inherit'],
  })?.trim();
}

function imageId(ref) {
  return docker(['image', 'inspect', '--format', '{{.Id}}', ref], process.env, 'pipe');
}

// With no manifest, build locally. A registry release always uses two immutable digests.
function candidate(file) {
  const manifest = file && read(file);
  const repo = (process.env.GITHUB_REPOSITORY || 'kenza-boutarfass/Projet_Devops').toLowerCase();
  if (file) {
    if (!/^[a-f0-9]{40}$/.test(manifest?.sha)) throw new Error('Invalid release commit.');
    for (const service of services) {
      const prefix = `ghcr.io/${repo}-${service}@sha256:`;
      const ref = manifest?.[service];
      if (typeof ref !== 'string' || !ref.startsWith(prefix) || !/^[a-f0-9]{64}$/.test(ref.slice(prefix.length))) {
        throw new Error(`Invalid GHCR digest for ${service}`);
      }
    }
  }

  const images = {};
  for (const service of services) {
    let ref = file ? manifest[service] : `take-over-${service}:build`;
    if (file) {
      docker(['pull', ref]);
      const label = '{{index .Config.Labels "org.opencontainers.image.revision"}}';
      if (docker(['image', 'inspect', '-f', label, ref], process.env, 'pipe') !== manifest.sha) {
        throw new Error('Commit mismatch for ' + service);
      }
    } else {
      docker(['build', '--provenance=false', '--quiet', '-t', ref, join(dir, '../..', service)]);
    }
    const id = imageId(ref);
    if (!file) {
      const pinned = `take-over-${service}:${id.slice(7)}`;
      docker(['tag', ref, pinned]);
      ref = pinned;
    }
    images[service] = { ref, id };
  }
  const id = createHash('sha256').update(JSON.stringify(images)).digest('hex').slice(0, 16);
  return { id, ...images };
}

function composeFor(target, release) {
  const file = join(state, target + '.secrets.json');
  if (!existsSync(file)) {
    if (history(target).current) throw new Error(`Restore missing secrets for ${target} first`);
    writeFileSync(file, JSON.stringify({ db: secret(), jwt: secret() }), { mode: 0o600, flag: 'wx' });
  }
  const { db, jwt } = read(file);
  const env = {
    ...process.env, RELEASE_DB_PASSWORD: db, RELEASE_JWT_SECRET: jwt, WEB_PORT: ports[target],
    BACKEND_IMAGE: release.backend.ref, FRONTEND_IMAGE: release.frontend.ref,
  };
  return (args, stdout) => docker(['compose', '-f', 'compose.yml', '-p', 'take-over-' + target, ...args], env, stdout);
}

async function smoke(target, release) {
  const compose = composeFor(target, release);
  for (const service of services) {
    const container = compose(['ps', '-q', service], 'pipe');
    if (!container || docker(['inspect', '-f', '{{.Image}}', container], process.env, 'pipe') !== release[service].id) {
      throw new Error(`Unexpected ${service} image on ${target}`);
    }
  }
  const url = 'http://127.0.0.1:' + ports[target];
  async function get(path) {
    const response = await fetch(url + path, { signal: AbortSignal.timeout(5000), redirect: 'error' });
    if (response.status !== 200) throw new Error(`${path} returned ${response.status}`);
    return response.text();
  }
  const health = JSON.parse(await get('/api/health'));
  if (health.status !== 'healthy' || health.database?.connected !== true ||
      (await get('/healthz')).trim() !== 'ok' || !(await get('/')).includes('id="root"')) {
    throw new Error('Smoke test failed on ' + url);
  }
  console.log(`${target} ${release.id} OK — ${url} (images, UI, Nginx, API, PostgreSQL)`);
}

async function start(target, release) {
  composeFor(target, release)(['up', '-d', '--wait', '--wait-timeout', '90']);
  await smoke(target, release);
}

async function deploy(target, release, rollback = false) {
  const { current } = history(target);
  for (const service of services) {
    if (imageId(release[service].ref) !== release[service].id) throw new Error('Image changed: ' + service);
  }
  const compose = composeFor(target, release);
  compose(['up', '-d', '--wait', '--wait-timeout', '90', 'db']);
  if (current && current.id !== release.id) {
    const backup = join(state, `${target}-${current.id}-${Date.now()}.dump`);
    const fd = openSync(backup + '.tmp', 'wx', 0o600);
    try {
      compose(['exec', '-T', 'db', 'pg_dump', '-U', 'postgres', '-Fc', 'take_over'], fd);
    } finally {
      closeSync(fd);
    }
    renameSync(backup + '.tmp', backup);
    console.log('Database snapshot: ' + backup);
  }
  if (!rollback) compose(['run', '--rm', '--no-deps', '-T', 'backend', 'node', 'src/db/init.js']);
  try {
    await start(target, release);
    if (current?.id === release.id) return;
    const file = historyPath(target);
    writeFileSync(file + '.tmp', JSON.stringify({ current: release, previous: current }, null, 2));
    renameSync(file + '.tmp', file);
  } catch (error) {
    if (current && current.id !== release.id) {
      console.error('Restoring ' + current.id);
      await start(target, current);
    } else if (!current) {
      compose(['stop', 'frontend', 'backend']);
    }
    throw error;
  }
}

async function main([command, arg, id, ...other]) {
  if (command === 'status' && !arg) {
    for (const target of Object.keys(ports)) {
      const { current, previous } = history(target);
      console.log(`${target}: current=${current?.id ?? '-'} previous=${previous?.id ?? '-'}`);
      if (!current) continue;
      try {
        await smoke(target, current);
      } catch (error) {
        console.error(target, error.message);
        process.exitCode = 1;
      }
    }
  } else if (['start', 'stop'].includes(command) && Object.hasOwn(ports, arg) && !id) {
    const { current } = history(arg);
    if (!current) throw new Error('No release for ' + arg);
    if (command === 'start') await start(arg, current);
    else composeFor(arg, current)(['stop']);
  } else if (command === 'stage' && !id) {
    await deploy('staging', candidate(arg));
  } else if (command === 'promote' && !id) {
    const { current } = history('staging');
    if (!current || current.id !== arg) throw new Error('Approve the exact current staging ID.');
    await smoke('staging', current);
    await deploy('production', current);
  } else if (command === 'rollback' && Object.hasOwn(ports, arg) && !other.length) {
    const { previous } = history(arg);
    if (!previous || previous.id !== id) throw new Error('Specify the exact previous ID for ' + arg);
    await deploy(arg, previous, true);
  } else {
    throw new Error('Usage: node infra/deploy/release.mjs stage [release.json] | status | promote ID | rollback ENV ID | start ENV | stop ENV');
  }
}

mkdirSync(state, { recursive: true, mode: 0o700 });
const lock = join(state, 'release.lock');
try {
  writeFileSync(lock, String(process.pid), { flag: 'wx' });
  try {
    await main(process.argv.slice(2));
  } finally {
    unlinkSync(lock);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
