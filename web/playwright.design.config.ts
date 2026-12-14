import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/design-system',
  outputDir: './test-results/design-system',
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:5175',
    viewport: { width: 1440, height: 1000 },
    channel: 'chrome',
    headless: true,
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'npm run design:preview',
      url: 'http://127.0.0.1:5175/__design',
      env: { CYKEEN_DEV_PORT: '5175' },
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: 'npm run dev',
      url: 'http://127.0.0.1:5176/',
      env: { CYKEEN_DEV_PORT: '5176' },
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
});
