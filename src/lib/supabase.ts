import { createClient, type SupabaseClient, type SupportedStorage } from '@supabase/supabase-js';
import { env, isSupabaseConfigured } from './env';

const PERSISTENCE_PREF_KEY = 'cadence.auth.persistence';
let client: SupabaseClient | null = null;
let clientInitAttempted = false;

function getActiveStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    const mode = window.sessionStorage.getItem(PERSISTENCE_PREF_KEY);
    return mode === 'session' ? window.sessionStorage : window.localStorage;
  } catch {
    return window.localStorage;
  }
}

const cadenceAuthStorage: SupportedStorage = {
  getItem(key) {
    if (typeof window === 'undefined') return null;
    try {
      return (
        getActiveStorage()?.getItem(key) ??
        window.localStorage.getItem(key) ??
        window.sessionStorage.getItem(key)
      );
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    if (typeof window === 'undefined') return;
    try {
      getActiveStorage()?.setItem(key, value);
    } catch {
      // Ignore storage quota errors
    }
  },
  removeItem(key) {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } catch {
      // Ignore storage access errors
    }
  },
};

/**
 * Configures whether Supabase Auth tokens persist across browser restarts (localStorage)
 * or clear when the browser tab/session closes (sessionStorage).
 */
export function setAuthSessionPersistence(remember: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (remember) {
      window.sessionStorage.removeItem(PERSISTENCE_PREF_KEY);
    } else {
      window.sessionStorage.setItem(PERSISTENCE_PREF_KEY, 'session');
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * Clears cached Supabase Auth session entries from both localStorage and sessionStorage.
 */
export function clearAuthSessionStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    for (const store of [window.localStorage, window.sessionStorage]) {
      const keysToDelete: string[] = [];
      for (let i = 0; i < store.length; i += 1) {
        const k = store.key(i);
        if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) {
          keysToDelete.push(k);
        }
      }
      keysToDelete.forEach((k) => store.removeItem(k));
    }
    window.sessionStorage.removeItem(PERSISTENCE_PREF_KEY);
  } catch {
    // Ignore storage access errors
  }
}

/**
 * Returns the browser Supabase client when VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
 * are validly configured. Otherwise returns null.
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) {
    return null;
  }

  if (!client && !clientInitAttempted) {
    clientInitAttempted = true;
    try {
      client = createClient(env.supabaseUrl, env.supabaseAnonKey, {
        auth: {
          storage: cadenceAuthStorage,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      });
    } catch {
      client = null;
    }
  }

  return client;
}
