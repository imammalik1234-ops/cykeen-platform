import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const venv = fileURLToPath(
  new URL(
    process.platform === 'win32' ? '../.venv/Scripts/python.exe' : '../.venv/bin/python',
    import.meta.url,
  ),
);
const python =
  process.env.CYKEEN_PYTHON || process.env.CYRAVA_PYTHON || (existsSync(venv) ? venv : 'python');
export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:5174',
    channel: 'chrome',
    headless: true,
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: `"${python}" -B scripts/e2e_backend.py`,
      url: 'http://127.0.0.1:18000',
      env: {
        ENVIRONMENT: 'test',
        DATABASE_URL: 'sqlite://',
        OPENAI_API_KEY: '',
        CYKEEN_AI_ENABLED: 'false',
      },
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: 'npm run dev',
      url: 'http://127.0.0.1:5174',
      env: {
        CYKEEN_DEV_PORT: '5174',
        CYKEEN_BACKEND_URL: 'http://127.0.0.1:18000',
        CYKEEN_BACKEND_ORIGIN: 'http://127.0.0.1:18000',
        VITE_LEGACY_APP_URL: 'http://127.0.0.1:18000',
      },
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
});
