const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../src/config');

const validEnvironment = {
  DATABASE_URL: 'postgresql://user:password@localhost:5432/app',
  JWT_SECRET: 'a-secure-test-secret-that-is-at-least-32-characters',
};

test('configuration requires database URL and JWT secret', () => {
  assert.throws(
    () => loadConfig({}),
    /DATABASE_URL, JWT_SECRET/
  );
});

test('configuration rejects a non-PostgreSQL database URL', () => {
  assert.throws(
    () => loadConfig({ ...validEnvironment, DATABASE_URL: 'https://localhost/app' }),
    /valid PostgreSQL connection URL/
  );
});

test('configuration rejects short JWT secrets', () => {
  assert.throws(
    () => loadConfig({ ...validEnvironment, JWT_SECRET: 'too-short' }),
    /at least 32 characters/
  );
});

test('configuration validates ports and applies documented defaults', () => {
  const config = loadConfig(validEnvironment);
  assert.equal(config.port, 5000);
  assert.equal(config.jwtExpiresIn, '7d');
  assert.equal(config.aiApiKey, '');

  assert.throws(
    () => loadConfig({ ...validEnvironment, PORT: '70000' }),
    /between 1 and 65535/
  );
});
