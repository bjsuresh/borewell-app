import { defineConfig, devices } from '@playwright/test';

/**
 * Tests of the app together with the API and PostgreSQL (`npm run test:e2e:cloud`).
 * Needs CLOUD_TEST_DATABASE_URL: an empty database used only for this.
 * Set PW_CHANNEL=chrome to use the installed Chrome instead of Playwright's own browser.
 */
const API = 'http://localhost:3100';
const WEB = 'http://localhost:4300';
const databaseUrl = process.env['CLOUD_TEST_DATABASE_URL'];
if (!databaseUrl) throw new Error('Set CLOUD_TEST_DATABASE_URL to an empty PostgreSQL database used only for tests');

export default defineConfig({
  testDir: './e2e-cloud',
  forbidOnly: !!process.env['CI'],
  reporter: 'list',
  timeout: 60_000,
  use: { baseURL: WEB, channel: process.env['PW_CHANNEL'], trace: 'retain-on-failure' },
  projects: [{ name: 'Mobile Chrome', use: { ...devices['Pixel 7'], channel: process.env['PW_CHANNEL'] } }],
  webServer: [
    {
      command: 'node src/main.ts',
      cwd: './server',
      url: `${API}/api/health`,
      env: {
        DATABASE_URL: databaseUrl,
        PORT: '3100',
        CORS_ORIGINS: WEB,
        SIGNUP_CODE: 'rig-code',
        RATE_LIMIT: '5000',
        LOG: 'off',
      },
    },
    {
      command: `npm start -- --port 4300 --define "API_BASE_URL='${API}'"`,
      url: WEB,
      timeout: 120_000,
    },
  ],
});
