import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

const DEMO_BASE_URL = 'http://127.0.0.1:4180';
const AUTH_FRONTEND_BASE_URL = 'http://127.0.0.1:4182';
const AUTH_BACKEND_URL = 'http://127.0.0.1:4181';

// When PW_EXTERNAL_SERVER=1, all servers (demo 4180, auth backend 4181, auth frontend 4182)
// are expected to already be running externally.
const externalServers = process.env.PW_EXTERNAL_SERVER === '1';

export default defineConfig({
  testDir: './tests',
  testMatch: /.*\.spec\.ts/,
  reporter: 'list',
  // Serial execution: all auth tests share one disposable backend/DB, and
  // running the demo and auth Vite servers' cold compiles concurrently starves
  // browser work on slower machines.
  workers: 1,
  fullyParallel: false,
  timeout: 30_000,
  retries: 0,
  use: {
    channel: 'chrome',
    headless: true,
    launchOptions: {
      args: ['--autoplay-policy=no-user-gesture-required'],
    },
  },
  projects: [
    {
      name: 'demo-mode',
      testMatch: /app\.spec\.ts/,
      use: {
        baseURL: DEMO_BASE_URL,
      },
    },
    {
      name: 'auth',
      testDir: './tests/auth',
      // First request to each lazy auth route compiles Vite modules on a cold cache.
      timeout: 60_000,
      use: {
        baseURL: AUTH_FRONTEND_BASE_URL,
      },
    },
  ],
  webServer: externalServers
    ? undefined
    : [
        {
          // Isolated E2E-only backend: in-memory DB, test-only credentials, no production env.
          command: 'node e2e/launchAuthServer.mjs',
          cwd: path.join(rootDir, 'tests'),
          url: `${AUTH_BACKEND_URL}/__e2e__/health`,
          reuseExistingServer: false,
          timeout: 60_000,
        },
        {
          // Existing demo-mode baseline server (kept on 4180, API URL pinned empty).
          // --bypass-lock: Vite 8 otherwise blocks two dev servers for the same project root;
          // demo (4180) and auth (4182) intentionally run side by side with different env.
          command: 'node ./node_modules/vite/bin/vite.js --port 4180 --host 127.0.0.1 --strictPort --bypass-lock',
          url: DEMO_BASE_URL,
          reuseExistingServer: false,
          timeout: 30_000,
          env: {
            ...process.env,
            VITE_API_URL: '',
            VITE_SUPABASE_URL: 'https://your-project-id.supabase.co',
            VITE_SUPABASE_ANON_KEY: 'your-supabase-anon-key',
            VITE_ALLOW_DEMO_MODE: 'true',
            VITE_YOUTUBE_SEARCH_PROXY_URL: '',
          },
        },
        {
          // Auth journey frontend: points only at the isolated E2E backend on 4181.
          command: 'node ./node_modules/vite/bin/vite.js --port 4182 --host 127.0.0.1 --strictPort --bypass-lock',
          url: AUTH_FRONTEND_BASE_URL,
          reuseExistingServer: false,
          timeout: 30_000,
          env: {
            ...process.env,
            VITE_API_URL: AUTH_BACKEND_URL,
            VITE_SUPABASE_URL: 'https://your-project-id.supabase.co',
            VITE_SUPABASE_ANON_KEY: 'your-supabase-anon-key',
            VITE_ALLOW_DEMO_MODE: 'false',
            VITE_YOUTUBE_SEARCH_PROXY_URL: '',
          },
        },
      ],
});
