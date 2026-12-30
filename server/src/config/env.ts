import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

function optionalTrimmedEnvString(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

const optionalSupabaseUrlSchema = z.preprocess(
  optionalTrimmedEnvString,
  z
    .string()
    .max(2048, 'SUPABASE_URL is too long.')
    .url('SUPABASE_URL must be a valid URL.')
    .refine((value) => {
      try {
        const parsed = new URL(value);
        if (parsed.username || parsed.password) return false;
        if (parsed.pathname !== '/' || parsed.search || parsed.hash) return false;
        if (parsed.protocol === 'https:') return true;
        return (
          parsed.protocol === 'http:' &&
          (parsed.hostname === 'localhost' ||
            parsed.hostname === '127.0.0.1' ||
            parsed.hostname === '[::1]')
        );
      } catch {
        return false;
      }
    }, 'SUPABASE_URL must be an HTTPS origin URL (HTTP is allowed only for localhost).')
    .transform((value) => value.replace(/\/+$/, ''))
    .optional()
);

const optionalSupabaseServiceRoleKeySchema = z.preprocess(
  optionalTrimmedEnvString,
  z
    .string()
    .min(20, 'SUPABASE_SERVICE_ROLE_KEY is invalid.')
    .max(4096, 'SUPABASE_SERVICE_ROLE_KEY is too long.')
    .optional()
);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  MONGODB_URI: z.string().min(1).optional(),
  MONGODB_DB_NAME: z.string().min(1).default('cadence'),
  JWT_ACCESS_SECRET: z
    .string()
    .min(16)
    .default('dev-access-secret-change-in-production-32chars'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16)
    .default('dev-refresh-secret-change-in-production-32chars'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  YOUTUBE_API_KEY: z.string().optional(),
  YOUTUBE_CACHE_TTL_MS: z.coerce.number().int().min(1000).default(300_000),
  SUPABASE_URL: optionalSupabaseUrlSchema,
  SUPABASE_SERVICE_ROLE_KEY: optionalSupabaseServiceRoleKeySchema,
});

export type ServerEnv = z.infer<typeof envSchema>;

export function loadEnv(raw: Record<string, string | undefined> = process.env): ServerEnv {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid server environment configuration: ${details}`);
  }

  if (parsed.data.NODE_ENV === 'production') {
    if (!parsed.data.MONGODB_URI) {
      throw new Error('MONGODB_URI is required in production.');
    }
    if (
      parsed.data.JWT_ACCESS_SECRET.startsWith('dev-') ||
      parsed.data.JWT_REFRESH_SECRET.startsWith('dev-')
    ) {
      throw new Error('Production JWT secrets must be explicitly configured.');
    }
  }

  if (Boolean(parsed.data.SUPABASE_URL) !== Boolean(parsed.data.SUPABASE_SERVICE_ROLE_KEY)) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured together.');
  }

  return parsed.data;
}

export const env = loadEnv();
