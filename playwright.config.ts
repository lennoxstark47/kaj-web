import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

const url = 'http://localhost:47174';
/** The API's test server plays GitHub too, so nothing leaves this computer. */
process.env.GITHUB_URL ??= 'http://127.0.0.1:47180';
process.env.MAIL_OUTBOX_DIR ??= join(tmpdir(), `kaj-e2e-mail-${process.pid}`);

/** Runs the real API from ../kaj-api on a new database, and the built web app. */
export default defineConfig({
  testDir: 'e2e',
  globalTeardown: './e2e/teardown.ts',
  outputDir: 'test-results',
  workers: 5,
  fullyParallel: true,
  reporter: [['list']],
  timeout: 30_000,
  use: {
    baseURL: url,
    browserName: 'chromium',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'npm --prefix ../kaj-api run e2e:server',
      url: 'http://localhost:47100/api/v1/health',
      env: {
        KAJ_URL: url,
        PORT: '47100',
        MAIL_OUTBOX_DIR: process.env.MAIL_OUTBOX_DIR,
        GITHUB_URL: process.env.GITHUB_URL,
        GITHUB_API_URL: 'http://127.0.0.1:47181',
      },
      gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
      timeout: 60_000,
    },
    {
      command: 'npx vite build --logLevel error && npx vite preview --port 47174',
      url,
      env: { KAJ_API_URL: 'http://localhost:47100' },
      timeout: 60_000,
    },
  ],
});
