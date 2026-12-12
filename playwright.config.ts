import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: /.*\.spec\.ts/,
  timeout: 30_000,
  retries: 0,
  use: {
    baseURL: 'http://127.0.0.1:4180',
    channel: 'chrome',
    headless: true,
    launchOptions: {
      args: ['--autoplay-policy=no-user-gesture-required'],
    },
  },
  webServer: {
    command: 'npm run preview -- --port 4180 --host 127.0.0.1 --bypass-lock',
    url: 'http://127.0.0.1:4180',
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
