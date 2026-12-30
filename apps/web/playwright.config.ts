import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 60000,
  fullyParallel: false,
  retries: 0,
  use: {
    baseURL: 'http://localhost:3000',
    headless: true,
    launchOptions: {
      executablePath: '/usr/bin/google-chrome',
    },
  },
  webServer: {
    command: 'pnpm dev:web',
    port: 3000,
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
  },
});
