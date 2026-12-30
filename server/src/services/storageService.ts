import { env, type ServerEnv } from '../config/env.js';
import { AppError } from '../utils/errors.js';

export const SUPPORTED_IMAGE_MIMES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
] as const;

export type SupportedImageMime = (typeof SUPPORTED_IMAGE_MIMES)[number];

export const STORAGE_BUCKETS = ['avatars', 'playlist-covers'] as const;

export type StorageBucket = (typeof STORAGE_BUCKETS)[number];

export interface StorageUploadInput {
  bucket: StorageBucket;
  objectPath: string;
  contentType: SupportedImageMime;
  body: Uint8Array;
}

export interface StorageUploadResult {
  publicUrl: string;
}

export interface StorageProvider {
  uploadObject(input: StorageUploadInput): Promise<StorageUploadResult>;
}

export interface StorageConfig {
  supabaseUrl: string;
  serviceRoleKey: string;
}

export type StorageFetch = (url: string, init: RequestInit) => Promise<Response>;

const STORAGE_REQUEST_TIMEOUT_MS = 15_000;
const OBJECT_PATH_SEGMENT_PATTERN = /^[A-Za-z0-9._-]+$/;

export function isStorageBucket(value: string): value is StorageBucket {
  return (STORAGE_BUCKETS as readonly string[]).includes(value);
}

export function resolveStorageConfig(
  envLike: Pick<ServerEnv, 'SUPABASE_URL' | 'SUPABASE_SERVICE_ROLE_KEY'>
): StorageConfig | null {
  const supabaseUrl = envLike.SUPABASE_URL?.trim();
  const serviceRoleKey = envLike.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceRoleKey) return null;
  return {
    supabaseUrl: supabaseUrl.replace(/\/+$/, ''),
    serviceRoleKey,
  };
}

function storageProviderError(): AppError {
  return new AppError(
    502,
    'storage_provider_error',
    'Image storage is temporarily unavailable. Please try again.'
  );
}

function isValidObjectPath(objectPath: string): boolean {
  const segments = objectPath.split('/');
  if (segments.length === 0) return false;
  return segments.every(
    (segment) =>
      segment.length > 0 &&
      segment !== '.' &&
      segment !== '..' &&
      OBJECT_PATH_SEGMENT_PATTERN.test(segment)
  );
}

export function createSupabaseStorageProvider(
  config: StorageConfig,
  fetchImpl: StorageFetch = fetch
): StorageProvider {
  const baseUrl = config.supabaseUrl.replace(/\/+$/, '');
  const serviceRoleKey = config.serviceRoleKey;

  return {
    async uploadObject(input: StorageUploadInput): Promise<StorageUploadResult> {
      if (!isStorageBucket(input.bucket)) {
        throw new AppError(500, 'internal_error', 'Invalid storage bucket configuration.');
      }
      if (!isValidObjectPath(input.objectPath)) {
        throw new AppError(500, 'internal_error', 'Invalid storage object path.');
      }

      const encodedPath = input.objectPath
        .split('/')
        .map((segment) => encodeURIComponent(segment))
        .join('/');
      const uploadUrl = `${baseUrl}/storage/v1/object/${input.bucket}/${encodedPath}`;

      let response: Response;
      try {
        response = await fetchImpl(uploadUrl, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${serviceRoleKey}`,
            apikey: serviceRoleKey,
            'Content-Type': input.contentType,
            'x-upsert': 'false',
          },
          body: input.body as unknown as BodyInit,
          signal: AbortSignal.timeout(STORAGE_REQUEST_TIMEOUT_MS),
        });
      } catch {
        throw storageProviderError();
      }

      await response.body?.cancel().catch(() => undefined);
      if (!response.ok) {
        throw storageProviderError();
      }

      return {
        publicUrl: `${baseUrl}/storage/v1/object/public/${input.bucket}/${encodedPath}`,
      };
    },
  };
}

let storageProviderOverride: StorageProvider | null | undefined = undefined;

export function setStorageProviderForTesting(
  provider: StorageProvider | null | undefined
): void {
  storageProviderOverride = provider;
}

export function getStorageProvider(): StorageProvider | null {
  if (storageProviderOverride !== undefined) return storageProviderOverride;

  // Defense in depth: automated tests must inject a fake provider and never
  // fall back to the real storage HTTP client.
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) return null;

  const config = resolveStorageConfig(env);
  if (!config) return null;
  return createSupabaseStorageProvider(config);
}
