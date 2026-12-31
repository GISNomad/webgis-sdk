import { defineConfig, devices } from '@playwright/test';

const CI = Boolean(process.env.CI);
const proxyServer = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;

export default defineConfig({
  testDir: './e2e',
  testMatch: '*.spec.ts',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: CI ? 1 : 0,
  workers: 2,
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
    // Edge 自动探测环境变量代理时会报 ERR_PROXY_CONNECTION_FAILED，显式透传更稳定
    ...(proxyServer ? { proxy: { server: proxyServer, bypass: process.env.NO_PROXY || '127.0.0.1,localhost' } } : {}),
  },
  projects: [{ name: 'chromium' }],
  webServer: {
    command: 'npm run dev',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: !CI,
    timeout: 120_000,
  },
});
