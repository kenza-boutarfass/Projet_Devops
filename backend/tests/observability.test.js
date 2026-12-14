const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
require('dotenv').config();
process.env.AI_API_URL = '';

const app = require('../src/app');
const { evaluateToolPolicy } = require('../src/services/policyEngine');

function requestApp(server, path) {
  return new Promise((resolve, reject) => {
    const { port } = server.address();
    http.get({ hostname: '127.0.0.1', port, path }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }).on('error', reject);
  });
}

test('GET /metrics exposes Prometheus 4 Golden Signals and Policy Engine metrics', async () => {
  evaluateToolPolicy({ role: 'STUDENT', toolName: 'list_tasks' });

  const server = app.listen(0);
  try {
    // Generate one sample HTTP request so HTTP counters/histograms have recorded observations
    await requestApp(server, '/api/auth/login');

    const res = await requestApp(server, '/metrics');
    assert.equal(res.status, 200);
    assert.match(res.headers['content-type'] || '', /text\/plain/);
    assert.match(res.body, /http_requests_total/);
    assert.match(res.body, /http_request_duration_seconds_bucket/);
    assert.match(res.body, /process_resident_memory_bytes/);
    assert.match(res.body, /agent_policy_decisions_total/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
