import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.e2e.ts',
  use: {
    channel: process.env.PW_CHANNEL || 'chrome',
    actionTimeout: 10000,
    baseURL: 'http://127.0.0.1:5184',
    trace: 'retain-on-failure',
  },
  workers: 1,
  timeout: 45000,
  webServer: [
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 5184 --strictPort',
      url: 'http://127.0.0.1:5184',
      reuseExistingServer: true,
    },
    {
      command: 'npm run preview -- --host 127.0.0.1 --port 4184 --strictPort',
      url: 'http://127.0.0.1:4184',
      reuseExistingServer: true,
    },
  ],
})
