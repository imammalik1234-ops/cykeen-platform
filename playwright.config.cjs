const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests/browser',
  workers: 1,
  timeout: 45000,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: process.env.ACCEPTANCE_REPORT || 'evidence/acceptance-browser-results.json' }]],
  use: {
    baseURL: process.env.ACCEPTANCE_BASE_URL,
    channel: 'chrome',
    headless: true,
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
});
