import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: /.*\.spec\.ts/,
  reporter: 'list',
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
  webServer:
    process.env.PW_EXTERNAL_SERVER === '1'
      ? undefined
      : {
          command: 'node ./node_modules/vite/bin/vite.js --port 4180 --host 127.0.0.1 --strictPort',
          url: 'http://127.0.0.1:4180',
          reuseExistingServer: false,
          timeout: 30_000,
          env: {
            ...process.env,
            VITE_SUPABASE_URL: 'https://your-project-id.supabase.co',
            VITE_SUPABASE_ANON_KEY: 'your-supabase-anon-key',
            VITE_ALLOW_DEMO_MODE: 'true',
          },
        },
});
