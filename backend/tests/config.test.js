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
  assert.equal(config.aiApiUrl, '');
  assert.equal(config.aiModel, 'qwen2.5:3b');
  assert.equal(config.aiTimeoutMs, 45000);
  assert.ok(config.corsOrigins.includes('http://localhost:5173'));
  assert.ok(config.corsOrigins.includes('http://localhost:8080'));

  const customCors = loadConfig({
    ...validEnvironment,
    CORS_ORIGINS: 'https://app.example.com, https://staging.example.com',
  });
  assert.deepEqual(customCors.corsOrigins, ['https://app.example.com', 'https://staging.example.com']);

  assert.throws(
    () => loadConfig({ ...validEnvironment, PORT: '70000' }),
    /between 1 and 65535/
  );
});

test('configuration validates AI_API_URL and AI_TIMEOUT_MS', () => {
  const withAi = loadConfig({
    ...validEnvironment,
    AI_API_URL: 'http://localhost:11434/v1/chat/completions',
    AI_MODEL: 'llama3.2:3b',
    AI_TIMEOUT_MS: '15000',
  });
  assert.equal(withAi.aiApiUrl, 'http://localhost:11434/v1/chat/completions');
  assert.equal(withAi.aiModel, 'llama3.2:3b');
  assert.equal(withAi.aiTimeoutMs, 15000);

  assert.throws(
    () => loadConfig({ ...validEnvironment, AI_API_URL: 'not-a-url' }),
    /AI_API_URL must be a valid http or https URL/
  );

  assert.throws(
    () => loadConfig({ ...validEnvironment, AI_API_URL: 'ftp://example.com/v1' }),
    /AI_API_URL must be a valid http or https URL/
  );

  assert.throws(
    () => loadConfig({ ...validEnvironment, AI_TIMEOUT_MS: '500' }),
    /AI_TIMEOUT_MS must be an integer between 1000 and 120000/
  );
});
