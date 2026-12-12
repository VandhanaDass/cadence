export const env = {
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL?.trim() || '',
  supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || '',
  appName: import.meta.env.VITE_APP_NAME?.trim() || 'Cadence',
  appUrl: import.meta.env.VITE_APP_URL?.trim() || 'http://localhost:5173',
};

export const isSupabaseConfigured = Boolean(
  env.supabaseUrl &&
    env.supabaseAnonKey &&
    !env.supabaseUrl.includes('your-project-id') &&
    !env.supabaseAnonKey.includes('your-supabase-anon-key')
);
