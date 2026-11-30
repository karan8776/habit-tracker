import { defineConfig, devices } from '@playwright/test';

/**
 * Runs the BUILT apps (run `pnpm build` first, or use `pnpm test:e2e` from the repo root):
 * the API on port 3100 against the test database, and the web app's production preview on 4173,
 * which forwards /api to the API exactly like the production host does.
 */
const API_PORT = 3100;
const WEB_PORT = 4173;
const MAIL_PORT = 3101;
const DATABASE_URL =
  process.env['E2E_DATABASE_URL'] ??
  process.env['TEST_DATABASE_URL'] ??
  'postgresql://habit:habit@localhost:5432/habit_tracker_test';
const isCI = Boolean(process.env['CI']);

// Lets a machine with a pre-installed Chromium use it instead of downloading one.
const executablePath = process.env['PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH'];

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
    // Deterministic runs: no slides or springs to wait for. Gesture specs turn motion back on.
    reducedMotion: 'reduce',
    ...(executablePath && { launchOptions: { executablePath } }),
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      command: 'node support/fake-mail-server.mjs',
      url: `http://localhost:${MAIL_PORT}/health`,
      env: { PORT: String(MAIL_PORT) },
      reuseExistingServer: !isCI,
      timeout: 15_000,
    },
    {
      command: 'pnpm --filter @habit/api db:deploy && pnpm --filter @habit/api start',
      url: `http://localhost:${API_PORT}/api/v1/health`,
      env: {
        NODE_ENV: 'production',
        PORT: String(API_PORT),
        DATABASE_URL,
        DIRECT_DATABASE_URL: DATABASE_URL, // migrations must target the same test database
        CORS_ORIGINS: `http://localhost:${WEB_PORT}`,
        LOG_LEVEL: 'warn',
        JWT_SECRET: 'e2e-only-jwt-secret-not-used-anywhere-else',
        // Every test (every simulated user and device) calls from 127.0.0.1: the production limits
        // (10/min for auth, 300/min otherwise, per IP) would block the suite.
        RATE_LIMIT_AUTH_PER_MINUTE: '1000',
        RATE_LIMIT_PER_MINUTE: '100000',
        // Emails go to a fake Resend (support/fake-mail-server.mjs), so tests can open the links.
        RESEND_API_KEY: 're_e2e_not_a_real_key',
        RESEND_API_URL: `http://localhost:${MAIL_PORT}/emails`,
        EMAIL_FROM: 'Habit Tracker <noreply@example.test>',
      },
      reuseExistingServer: !isCI,
      timeout: 60_000,
    },
    {
      command: 'pnpm --filter @habit/web preview',
      url: `http://localhost:${WEB_PORT}`,
      env: { API_PROXY_TARGET: `http://localhost:${API_PORT}` },
      reuseExistingServer: !isCI,
      timeout: 60_000,
    },
  ],
});
