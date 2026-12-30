import { test as base, expect, type Page } from '@playwright/test';

export const AUTH_BACKEND_URL = 'http://127.0.0.1:4181';
export const AUTH_FRONTEND_ORIGIN = 'http://127.0.0.1:4182';

export const ACCESS_TOKEN_KEY = 'cadence.auth.accessToken';
export const REFRESH_TOKEN_KEY = 'cadence.auth.refreshToken';
export const PERSISTENCE_KEY = 'cadence.auth.persistence';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);

export interface TestUser {
  fullName: string;
  username: string;
  email: string;
  password: string;
}

export interface AuthResponse {
  user: {
    id: string;
    email: string;
    profile: {
      id: string;
      username: string;
      displayName: string;
      avatarUrl: string | null;
      bio: string;
      onboardingCompleted: boolean;
      favoriteGenres: string[];
    };
    settings: {
      privateRoomsDefault: boolean;
      showListeningActivity: boolean;
      allowFriendRequests: boolean;
      allowRoomInvites: boolean;
      joinNotifications: boolean;
      reactionSounds: boolean;
      themeAccent: string;
      themeMode: string;
    };
  };
  accessToken: string;
  refreshToken: string;
}

interface BackendHealth {
  ok: boolean;
  isolated: boolean;
  mode: string;
  nodeEnv: string;
  database: string;
  host: string;
  port: number;
}

interface BackendResult<T> {
  status: number;
  body: T;
}

let userCounter = 0;

export function makeUniqueUser(overrides: Partial<TestUser> = {}): TestUser {
  userCounter += 1;
  const stamp = `${Date.now().toString(36)}${userCounter.toString(36)}`.slice(-10);
  return {
    fullName: 'E2E Listener',
    username: `e2e_${stamp}`,
    email: `e2e_${stamp}@example.com`,
    password: 'E2ePassword123!',
    ...overrides,
  };
}

export function makeUniqueUsername(): string {
  return makeUniqueUser().username;
}

export async function backendFetch<T>(
  path: string,
  init: RequestInit = {}
): Promise<BackendResult<T>> {
  const headers: Record<string, string> = {
    ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...((init.headers as Record<string, string> | undefined) ?? {}),
  };
  const res = await fetch(`${AUTH_BACKEND_URL}${path}`, { ...init, headers });
  const body = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, body };
}

/**
 * Verifies we are talking to the isolated in-memory auth backend and wipes its
 * disposable state (users + auth rate-limiter counters) before every test.
 */
export async function resetIsolatedAuthBackend(): Promise<void> {
  const healthRes = await fetch(`${AUTH_BACKEND_URL}/__e2e__/health`);
  if (!healthRes.ok) {
    throw new Error(`Isolated auth backend health check failed with HTTP ${healthRes.status}.`);
  }
  const health = (await healthRes.json()) as BackendHealth;
  if (
    health.ok !== true ||
    health.isolated !== true ||
    health.mode !== 'isolated-auth-e2e' ||
    health.database !== 'in-memory' ||
    health.nodeEnv !== 'test' ||
    health.host !== '127.0.0.1' ||
    health.port !== 4181
  ) {
    throw new Error(`Refusing to run auth E2E against a non-isolated backend: ${JSON.stringify(health)}`);
  }

  const resetRes = await fetch(`${AUTH_BACKEND_URL}/__e2e__/reset`, { method: 'POST' });
  if (!resetRes.ok) {
    throw new Error(`Failed to reset isolated auth backend: HTTP ${resetRes.status}.`);
  }
}

export const test = base.extend<{ _isolationGuard: void }>({
  _isolationGuard: [
    async ({ context }, use) => {
      await resetIsolatedAuthBackend();

      const blockedExternalRequests: string[] = [];
      await context.route('**/*', async (route) => {
        const request = route.request();
        let url: URL;
        try {
          url = new URL(request.url());
        } catch {
          await route.continue();
          return;
        }
        if (url.protocol !== 'http:' && url.protocol !== 'https:') {
          await route.continue();
          return;
        }
        if (LOOPBACK_HOSTS.has(url.hostname)) {
          await route.continue();
          return;
        }
        if (FONT_HOSTS.has(url.hostname)) {
          // Google Fonts from index.html are not needed by auth journeys.
          await route.abort();
          return;
        }
        blockedExternalRequests.push(`${request.method()} ${url.origin}${url.pathname}`);
        await route.abort();
      });

      await use();

      if (blockedExternalRequests.length > 0) {
        throw new Error(
          `Auth E2E blocked unexpected external request(s): ${blockedExternalRequests.join(', ')}`
        );
      }
    },
    { auto: true },
  ],
});

export { expect };

export async function signUpViaApi(user: TestUser): Promise<AuthResponse> {
  const res = await backendFetch<AuthResponse & { error?: string; message?: string }>(
    '/api/auth/signup',
    {
      method: 'POST',
      body: JSON.stringify({
        fullName: user.fullName,
        username: user.username,
        email: user.email,
        password: user.password,
      }),
    }
  );
  if (res.status !== 201) {
    throw new Error(`API signup failed (${res.status}): ${JSON.stringify(res.body)}`);
  }
  return res.body;
}

export async function completeOnboardingViaApi(
  accessToken: string,
  user: TestUser,
  overrides: {
    displayName?: string;
    username?: string;
    favoriteGenres?: string[];
    showListeningActivity?: boolean;
  } = {}
): Promise<void> {
  const res = await backendFetch<{ error?: string; message?: string }>('/api/onboarding', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({
      displayName: overrides.displayName ?? user.fullName,
      username: overrides.username ?? user.username,
      avatarUrl: null,
      bio: 'E2E test listener',
      favoriteGenres: overrides.favoriteGenres ?? ['Electronic'],
      showListeningActivity: overrides.showListeningActivity ?? true,
      allowFriendRequests: true,
      allowRoomInvites: true,
    }),
  });
  if (res.status !== 200) {
    throw new Error(`API onboarding failed (${res.status}): ${JSON.stringify(res.body)}`);
  }
}

export async function createOnboardedUser(overrides: Partial<TestUser> = {}) {
  const user = makeUniqueUser(overrides);
  const session = await signUpViaApi(user);
  await completeOnboardingViaApi(session.accessToken, user);
  return { user, session };
}

export async function loginViaApi(email: string, password: string): Promise<AuthResponse> {
  const res = await backendFetch<AuthResponse & { error?: string; message?: string }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }
  );
  if (res.status !== 200) {
    throw new Error(`API login failed (${res.status}): ${JSON.stringify(res.body)}`);
  }
  return res.body;
}

export async function refreshViaApi(
  refreshToken: string
): Promise<BackendResult<{ error?: string; message?: string; accessToken?: string }>> {
  return backendFetch('/api/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken }),
  });
}

export async function getMeViaApi(
  accessToken: string
): Promise<BackendResult<{ user: AuthResponse['user']; error?: string; message?: string }>> {
  return backendFetch('/api/auth/me', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export async function requestPasswordResetViaApi(email: string): Promise<BackendResult<{ accepted?: boolean; error?: string }>> {
  return backendFetch('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function capturePasswordResetToken(
  email: string
): Promise<BackendResult<{ token?: string; error?: string }>> {
  return backendFetch('/__e2e__/password-reset-token', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function expirePasswordReset(email: string): Promise<BackendResult<{ ok?: boolean; error?: string }>> {
  return backendFetch('/__e2e__/expire-password-reset', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export interface StoredTokens {
  local: {
    accessToken: string | null;
    refreshToken: string | null;
    persistence: string | null;
  };
  session: {
    accessToken: string | null;
    refreshToken: string | null;
    persistence: string | null;
  };
}

export async function readStoredTokens(page: Page): Promise<StoredTokens> {
  return page.evaluate(
    ({ accessKey, refreshKey, persistenceKey }) => ({
      local: {
        accessToken: window.localStorage.getItem(accessKey),
        refreshToken: window.localStorage.getItem(refreshKey),
        persistence: window.localStorage.getItem(persistenceKey),
      },
      session: {
        accessToken: window.sessionStorage.getItem(accessKey),
        refreshToken: window.sessionStorage.getItem(refreshKey),
        persistence: window.sessionStorage.getItem(persistenceKey),
      },
    }),
    {
      accessKey: ACCESS_TOKEN_KEY,
      refreshKey: REFRESH_TOKEN_KEY,
      persistenceKey: PERSISTENCE_KEY,
    }
  );
}

/**
 * Seeds tokens directly into browser storage so a test can start authenticated
 * without spending auth-rate-limiter requests on login. Uses storage directly
 * (no init script) so subsequent reloads observe real token rotation.
 */
export async function seedSession(
  page: Page,
  tokens: { accessToken: string; refreshToken: string },
  options: { remember?: boolean } = {}
): Promise<void> {
  const remember = options.remember ?? true;
  await page.goto('/login');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Log in to your account');
  await page.evaluate(
    ({ accessToken, refreshToken, rememberSession, keys }) => {
      window.localStorage.clear();
      window.sessionStorage.clear();
      const store = rememberSession ? window.localStorage : window.sessionStorage;
      if (!rememberSession) {
        window.sessionStorage.setItem(keys.persistenceKey, 'session');
      }
      store.setItem(keys.accessKey, accessToken);
      store.setItem(keys.refreshKey, refreshToken);
    },
    {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      rememberSession: remember,
      keys: {
        accessKey: ACCESS_TOKEN_KEY,
        refreshKey: REFRESH_TOKEN_KEY,
        persistenceKey: PERSISTENCE_KEY,
      },
    }
  );
}

export async function fillLoginForm(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
}

export async function submitLogin(page: Page, expectedStatus: number): Promise<void> {
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) => res.url().endsWith('/api/auth/login') && res.request().method() === 'POST'
    ),
    page.getByRole('button', { name: 'Log In' }).click(),
  ]);
  expect(response.status()).toBe(expectedStatus);
}

export async function loginThroughUi(
  page: Page,
  email: string,
  password: string,
  expectedStatus = 200
): Promise<void> {
  await fillLoginForm(page, email, password);
  await submitLogin(page, expectedStatus);
}

export async function fillSignupForm(
  page: Page,
  user: TestUser,
  options: { acceptTerms?: boolean } = {}
): Promise<void> {
  await page.getByLabel('Full name').fill(user.fullName);
  await page.getByLabel('Username').fill(user.username);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByLabel('Confirm password', { exact: true }).fill(user.password);
  if (options.acceptTerms) {
    await page.getByRole('checkbox').check();
  }
}

export async function submitSignup(page: Page, expectedStatus: number): Promise<void> {
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) => res.url().endsWith('/api/auth/signup') && res.request().method() === 'POST'
    ),
    page.getByRole('button', { name: 'Create Account' }).click(),
  ]);
  expect(response.status()).toBe(expectedStatus);
}
