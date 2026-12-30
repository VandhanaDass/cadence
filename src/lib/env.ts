export interface SupabaseEnvInput {
  supabaseUrl: string;
  supabaseAnonKey: string;
  isProd: boolean;
  hostname?: string;
  allowDemoFlag?: string;
}

export interface SupabaseEnvEvaluation {
  isSupabaseConfigured: boolean;
  isLocalHost: boolean;
  allowDemoMode: boolean;
  isProductionMissingSupabase: boolean;
  configError: string | null;
}

export function normalizeSupabaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const cleanedPath = parsed.pathname
      .replace(/\/(rest|auth|functions|storage|realtime)\/v1\/?.*$/i, '')
      .replace(/\/+$/, '');
    return `${parsed.origin}${cleanedPath}`;
  } catch {
    return trimmed.replace(/\/+$/, '');
  }
}

export function isValidSupabaseUrl(rawUrl: string): boolean {
  const trimmed = normalizeSupabaseUrl(rawUrl);
  if (!trimmed || trimmed.includes('your-project-id')) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return Boolean(parsed.hostname);
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function isLocalHostname(hostname?: string): boolean {
  if (!hostname) return true;
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

export function evaluateSupabaseEnv(input: SupabaseEnvInput): SupabaseEnvEvaluation {
  const urlTrimmed = normalizeSupabaseUrl(input.supabaseUrl);
  const keyTrimmed = input.supabaseAnonKey.trim();
  const isLocalHost = !input.isProd || isLocalHostname(input.hostname);
  const allowDemoMode = input.allowDemoFlag === 'true' || isLocalHost;

  const hasUrlPlaceholder = !urlTrimmed || urlTrimmed.includes('your-project-id');
  const hasKeyPlaceholder = !keyTrimmed || keyTrimmed.includes('your-supabase-anon-key');
  const urlValid = !hasUrlPlaceholder && isValidSupabaseUrl(urlTrimmed);

  const isSupabaseConfigured = Boolean(!hasUrlPlaceholder && !hasKeyPlaceholder && urlValid);
  const isProductionMissingSupabase = Boolean(!isSupabaseConfigured && input.isProd && !allowDemoMode);

  let configError: string | null = null;
  if (!hasUrlPlaceholder && !urlValid) {
    configError =
      'VITE_SUPABASE_URL is invalid. Expected an HTTPS Supabase project URL (e.g. https://your-ref.supabase.co).';
  } else if (!hasUrlPlaceholder && hasKeyPlaceholder) {
    configError = 'VITE_SUPABASE_ANON_KEY is missing or still uses the example placeholder.';
  } else if (isProductionMissingSupabase) {
    configError =
      'Supabase authentication is not configured for this production deployment. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your hosting environment variables.';
  }

  return {
    isSupabaseConfigured,
    isLocalHost,
    allowDemoMode,
    isProductionMissingSupabase,
    configError,
  };
}

export const env = {
  apiUrl: normalizeSupabaseUrl(import.meta.env.VITE_API_URL || ''),
  supabaseUrl: normalizeSupabaseUrl(import.meta.env.VITE_SUPABASE_URL || ''),
  supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || '',
  appName: import.meta.env.VITE_APP_NAME?.trim() || 'Cadence',
  appUrl: import.meta.env.VITE_APP_URL?.trim() || 'http://localhost:5173',
  youtubeSearchProxyUrl: import.meta.env.VITE_YOUTUBE_SEARCH_PROXY_URL?.trim() || '',
  allowDemoFlag: import.meta.env.VITE_ALLOW_DEMO_MODE?.trim() || '',
};

export const isBackendConfigured = Boolean(env.apiUrl && !env.apiUrl.includes('your-api-url'));

const envEval = evaluateSupabaseEnv({
  supabaseUrl: env.supabaseUrl,
  supabaseAnonKey: env.supabaseAnonKey,
  isProd: Boolean(import.meta.env.PROD),
  hostname: typeof window !== 'undefined' ? window.location.hostname : undefined,
  allowDemoFlag: env.allowDemoFlag,
});

export const isSupabaseConfigured = isBackendConfigured || envEval.isSupabaseConfigured;
export const allowDemoMode = isBackendConfigured ? false : envEval.allowDemoMode;
export const isProductionMissingSupabase = isBackendConfigured
  ? false
  : envEval.isProductionMissingSupabase;
export const supabaseConfigError = isBackendConfigured ? null : envEval.configError;

/**
 * Resolves the server-side proxy URL for YouTube Data API v3 search.
 * YouTube API keys are NEVER read from VITE_* env vars or bundled into frontend JS.
 */
export const youtubeSearchEndpoint = env.youtubeSearchProxyUrl
  ? env.youtubeSearchProxyUrl
  : isBackendConfigured
    ? `${env.apiUrl.replace(/\/$/, '')}/api/youtube/search`
    : envEval.isSupabaseConfigured
      ? `${env.supabaseUrl.replace(/\/$/, '')}/functions/v1/youtube-search`
      : '';

export const hasYouTubeSearchProxy = Boolean(youtubeSearchEndpoint);
