import { env, isBackendConfigured } from './env';

const ACCESS_TOKEN_KEY = 'cadence.auth.accessToken';
const REFRESH_TOKEN_KEY = 'cadence.auth.refreshToken';
const PERSISTENCE_PREF_KEY = 'cadence.auth.persistence';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function getPreferredStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(PERSISTENCE_PREF_KEY) === 'session'
      ? window.sessionStorage
      : window.localStorage;
  } catch {
    return window.localStorage;
  }
}

export function setAuthTokenPersistence(remember: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (remember) {
      window.sessionStorage.removeItem(PERSISTENCE_PREF_KEY);
    } else {
      window.sessionStorage.setItem(PERSISTENCE_PREF_KEY, 'session');
    }
  } catch {
    // ignore
  }
}

export function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return (
      getPreferredStorage()?.getItem(ACCESS_TOKEN_KEY) ??
      window.localStorage.getItem(ACCESS_TOKEN_KEY) ??
      window.sessionStorage.getItem(ACCESS_TOKEN_KEY)
    );
  } catch {
    return null;
  }
}

export function getRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return (
      getPreferredStorage()?.getItem(REFRESH_TOKEN_KEY) ??
      window.localStorage.getItem(REFRESH_TOKEN_KEY) ??
      window.sessionStorage.getItem(REFRESH_TOKEN_KEY)
    );
  } catch {
    return null;
  }
}

export function setAuthTokens(accessToken: string, refreshToken: string): void {
  if (typeof window === 'undefined') return;
  try {
    const store = getPreferredStorage() ?? window.localStorage;
    store.setItem(ACCESS_TOKEN_KEY, accessToken);
    store.setItem(REFRESH_TOKEN_KEY, refreshToken);
    window.dispatchEvent(new CustomEvent('cadence:auth-tokens-updated', { detail: { accessToken } }));
  } catch {
    // ignore
  }
}

export function clearAuthTokens(): void {
  if (typeof window === 'undefined') return;
  try {
    for (const store of [window.localStorage, window.sessionStorage]) {
      store.removeItem(ACCESS_TOKEN_KEY);
      store.removeItem(REFRESH_TOKEN_KEY);
    }
    window.sessionStorage.removeItem(PERSISTENCE_PREF_KEY);
    window.dispatchEvent(new CustomEvent('cadence:auth-tokens-cleared'));
  } catch {
    // ignore
  }
}

let inflightRefresh: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (inflightRefresh) return inflightRefresh;

  const refreshToken = getRefreshToken();
  if (!refreshToken || !isBackendConfigured) return null;

  inflightRefresh = (async () => {
    try {
      const res = await fetch(`${env.apiUrl.replace(/\/$/, '')}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });

      if (!res.ok) {
        clearAuthTokens();
        return null;
      }

      const data = (await res.json()) as { accessToken?: string; refreshToken?: string };
      if (!data.accessToken || !data.refreshToken) {
        clearAuthTokens();
        return null;
      }

      setAuthTokens(data.accessToken, data.refreshToken);
      return data.accessToken;
    } catch {
      return null;
    } finally {
      inflightRefresh = null;
    }
  })();

  return inflightRefresh;
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  auth?: boolean;
  signal?: AbortSignal;
}

function isBinaryBody(body: unknown): body is Blob | ArrayBuffer | ArrayBufferView {
  return (
    (typeof Blob !== 'undefined' && body instanceof Blob) ||
    (typeof ArrayBuffer !== 'undefined' &&
      (body instanceof ArrayBuffer || ArrayBuffer.isView(body)))
  );
}

function hasHeader(headers: Record<string, string>, name: string): boolean {
  const target = name.toLowerCase();
  return Object.keys(headers).some((k) => k.toLowerCase() === target);
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  if (!isBackendConfigured) {
    throw new ApiError(503, 'backend_not_configured', 'Backend API URL is not configured.');
  }

  const baseUrl = env.apiUrl.replace(/\/$/, '');
  const url = path.startsWith('http') ? path : `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  const method = options.method ?? 'GET';
  const useAuth = options.auth !== false;
  const binary = isBinaryBody(options.body);
  const requestBody: BodyInit | undefined =
    options.body === undefined
      ? undefined
      : binary
        ? (options.body as BodyInit)
        : JSON.stringify(options.body);

  const makeHeaders = (token: string | null) => {
    const headers: Record<string, string> = { ...(options.headers ?? {}) };
    if (options.body !== undefined && !hasHeader(headers, 'content-type')) {
      if (binary) {
        if (typeof Blob !== 'undefined' && options.body instanceof Blob && options.body.type) {
          headers['Content-Type'] = options.body.type;
        }
      } else {
        headers['Content-Type'] = 'application/json';
      }
    }
    if (useAuth && token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  };

  let token = useAuth ? getAccessToken() : null;
  let res: Response;

  try {
    res = await fetch(url, {
      method,
      headers: makeHeaders(token),
      body: requestBody,
      signal: options.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiError(0, 'network_error', 'Unable to reach the Cadence backend server.');
  }

  if (res.status === 401 && useAuth && getRefreshToken()) {
    const nextToken = await refreshAccessToken();
    if (nextToken) {
      token = nextToken;
      res = await fetch(url, {
        method,
        headers: makeHeaders(token),
        body: requestBody,
        signal: options.signal,
      });
    }
  }

  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;

  if (!res.ok) {
    throw new ApiError(
      res.status,
      String(json.error ?? 'api_error'),
      String(json.message ?? `Request failed with status ${res.status}`)
    );
  }

  return json as T;
}
