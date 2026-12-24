import { defineConfig, devices } from '@playwright/test';

const CI = Boolean(process.env.CI);

export default defineConfig({
  testDir: './e2e',
  testMatch: '*.spec.ts',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: CI ? 1 : 0,
  workers: CI ? 2 : 4,
  outputDir: process.env.PLAYWRIGHT_OUTPUT_DIR || 'test-results',
  reporter: CI
    ? [['github'], ['html', { open: 'never' }]]
    : 'line',
  use: {
    baseURL: 'http://127.0.0.1:5173',
    trace: CI ? 'retain-on-failure' : 'off',
    screenshot: CI ? 'only-on-failure' : 'off',
    ...devices['Desktop Chrome'],
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  },
  projects: [{ name: 'chromium' }],
  webServer: {
    command: 'npm run dev',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: !CI,
    timeout: 120_000,
  },
});
