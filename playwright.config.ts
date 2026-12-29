import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

/**
 * All ports here are below 32768. Above it, Linux gives them to outgoing connections at random, and the
 * test server opens many while it fills its database. One that got 47100 stopped a run on GitHub.
 */
const url = 'http://localhost:17174';
/** The API's test server plays GitHub and OpenRouter too, so nothing leaves this computer. */
process.env.GITHUB_URL ??= 'http://127.0.0.1:17180';
process.env.MAIL_OUTBOX_DIR ??= join(tmpdir(), `kaj-e2e-mail-${process.pid}`);

/** Runs the real API from ../kaj-api on a new database, and the built web app. */
export default defineConfig({
  testDir: 'e2e',
  globalTeardown: './e2e/teardown.ts',
  outputDir: 'test-results',
  // 4, not more: the two accessibility sweeps hold a browser for about a minute each, and five at
  // once left every other test waiting for a core on an 8-core machine.
  workers: 4,
  fullyParallel: true,
  reporter: [['list']],
  // 45, not 30: a test that opens a second browser needs room when the machine is busy. A hang
  // still fails, just later.
  timeout: 45_000,
  // 10, not 5: on GitHub's machines a page can need more than five seconds to show what it loads.
  // It only takes longer when something is really missing.
  expect: { timeout: 10_000 },
  use: {
    baseURL: url,
    browserName: 'chromium',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'npm --prefix ../kaj-api run e2e:server',
      url: 'http://localhost:17100/api/v1/health',
      env: {
        KAJ_URL: url,
        PORT: '17100',
        MAIL_OUTBOX_DIR: process.env.MAIL_OUTBOX_DIR,
        GITHUB_URL: process.env.GITHUB_URL,
        GITHUB_API_URL: 'http://127.0.0.1:17181',
        OPENROUTER_URL: 'http://127.0.0.1:17182',
      },
      gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
      timeout: 60_000,
    },
    {
      command: 'npx vite build --logLevel error && npx vite preview --port 17174',
      url,
      env: { KAJ_API_URL: 'http://localhost:17100' },
      timeout: 60_000,
    },
  ],
});
