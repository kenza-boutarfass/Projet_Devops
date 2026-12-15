const { defineConfig } = require('@playwright/test')
const { randomBytes } = require('node:crypto')

const databaseUrl = process.env.E2E_DATABASE_URL
if (!databaseUrl || !new URL(databaseUrl).pathname.endsWith('_test')) {
  throw new Error('Set E2E_DATABASE_URL to an initialized PostgreSQL database ending in _test.')
}

const frontend = 'http://127.0.0.1:4173'
const api = 'http://127.0.0.1:5100/api'

module.exports = defineConfig({
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: frontend,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node src/server.js',
      cwd: '../backend',
      url: api + '/health',
      env: {
        PORT: '5100',
        CORS_ORIGINS: frontend,
        DATABASE_URL: databaseUrl,
        JWT_SECRET: randomBytes(32).toString('hex'),
        AI_API_URL: '',
        AI_API_KEY: '',
      },
    },
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 4173 --strictPort',
      cwd: '../frontend',
      url: frontend,
      env: { VITE_API_URL: api },
    },
  ],
  metadata: { api },
})
