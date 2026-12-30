import { describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import {
  createSupabaseStorageProvider,
  type StorageFetch,
  type StorageBucket,
} from '../src/services/storageService.js';
import {
  buildUploadObjectPath,
  detectImageMime,
  validateImageUpload,
} from '../src/services/uploadService.js';
import { AppError } from '../src/utils/errors.js';

const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const GIF_BYTES = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'binary');
const WEBP_BYTES = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x10, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP'),
  Buffer.from('VP8 '),
]);

function captureError(fn: () => unknown): AppError {
  try {
    fn();
  } catch (err) {
    if (err instanceof AppError) return err;
    throw err;
  }
  throw new Error('Expected function to throw an AppError.');
}

describe('Server storage configuration', () => {
  it('treats missing or blank Supabase storage variables as optional', () => {
    expect(loadEnv({}).SUPABASE_URL).toBeUndefined();
    expect(loadEnv({}).SUPABASE_SERVICE_ROLE_KEY).toBeUndefined();
    const blank = loadEnv({ SUPABASE_URL: '   ', SUPABASE_SERVICE_ROLE_KEY: '' });
    expect(blank.SUPABASE_URL).toBeUndefined();
    expect(blank.SUPABASE_SERVICE_ROLE_KEY).toBeUndefined();
  });

  it('accepts a valid Supabase URL and key, trimming whitespace and trailing slash', () => {
    const key = 'k'.repeat(40);
    const parsed = loadEnv({
      SUPABASE_URL: '  https://demo-project.supabase.co/  ',
      SUPABASE_SERVICE_ROLE_KEY: `  ${key}  `,
    });
    expect(parsed.SUPABASE_URL).toBe('https://demo-project.supabase.co');
    expect(parsed.SUPABASE_SERVICE_ROLE_KEY).toBe(key);
  });

  it('allows localhost HTTP Supabase URLs for local development', () => {
    const parsed = loadEnv({
      SUPABASE_URL: 'http://localhost:54321',
      SUPABASE_SERVICE_ROLE_KEY: 'k'.repeat(40),
    });
    expect(parsed.SUPABASE_URL).toBe('http://localhost:54321');
  });

  it('rejects partial, invalid, or insecure Supabase configuration without leaking secrets', () => {
    const secret = 'super-secret-service-role-key-value';
    expect(() => loadEnv({ SUPABASE_URL: 'https://demo.supabase.co' })).toThrow(
      /SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured together/
    );
    expect(() =>
      loadEnv({ SUPABASE_SERVICE_ROLE_KEY: secret })
    ).toThrow(/SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured together/);
    expect(() =>
      loadEnv({ SUPABASE_URL: 'not-a-url', SUPABASE_SERVICE_ROLE_KEY: secret })
    ).toThrow(/SUPABASE_URL/);
    expect(() => loadEnv({ SUPABASE_URL: 'https://demo.supabase.co/path', SUPABASE_SERVICE_ROLE_KEY: secret })).toThrow(
      /SUPABASE_URL/
    );
    expect(() =>
      loadEnv({ SUPABASE_URL: 'http://demo.supabase.co', SUPABASE_SERVICE_ROLE_KEY: secret })
    ).toThrow(/SUPABASE_URL/);
    expect(() =>
      loadEnv({ SUPABASE_URL: 'https://demo.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'short' })
    ).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);

    try {
      loadEnv({ SUPABASE_URL: 'http://demo.supabase.co', SUPABASE_SERVICE_ROLE_KEY: secret });
    } catch (err) {
      expect((err as Error).message).not.toContain(secret);
    }
  });
});

describe('Image upload validation', () => {
  it('detects PNG, JPEG, WebP, GIF87a, and GIF89a magic bytes', () => {
    expect(detectImageMime(PNG_BYTES)).toBe('image/png');
    expect(detectImageMime(JPEG_BYTES)).toBe('image/jpeg');
    expect(detectImageMime(WEBP_BYTES)).toBe('image/webp');
    expect(detectImageMime(GIF_BYTES)).toBe('image/gif');
    expect(
      detectImageMime(Buffer.from('GIF87a\x01\x00\x01\x00\x00\x00\x00;', 'binary'))
    ).toBe('image/gif');
  });

  it('returns null for unknown or truncated content', () => {
    expect(detectImageMime(Buffer.from('<svg></svg>'))).toBeNull();
    expect(detectImageMime(PNG_BYTES.subarray(0, 7))).toBeNull();
    expect(detectImageMime(JPEG_BYTES.subarray(0, 2))).toBeNull();
    expect(
      detectImageMime(
        Buffer.concat([
          Buffer.from('RIFF'),
          Buffer.from([0x10, 0x00, 0x00, 0x00]),
          Buffer.from('WAVE'),
        ])
      )
    ).toBeNull();
  });

  it('accepts every supported format when declared and actual MIME agree', () => {
    const fixtures = [
      ['image/png', PNG_BYTES],
      ['image/jpeg', JPEG_BYTES],
      ['image/webp', WEBP_BYTES],
      ['image/gif', GIF_BYTES],
    ] as const;
    for (const [mime, bytes] of fixtures) {
      const result = validateImageUpload(`${mime}; charset=binary`, bytes);
      expect(result.mime).toBe(mime);
      expect(result.bytes).toBe(bytes);
    }
  });

  it('rejects unsupported types, empty bodies, oversized bodies, and MIME/signature mismatches', () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');

    expect(captureError(() => validateImageUpload('image/svg+xml', svg))).toMatchObject({
      statusCode: 400,
      code: 'invalid_file_type',
    });
    expect(captureError(() => validateImageUpload('image/png', Buffer.alloc(0)))).toMatchObject({
      statusCode: 400,
      code: 'invalid_file_size',
    });
    expect(captureError(() => validateImageUpload('image/png', undefined))).toMatchObject({
      statusCode: 400,
      code: 'invalid_file_size',
    });
    expect(captureError(() => validateImageUpload('image/png', { contentType: 'image/png' }))).toMatchObject({
      statusCode: 400,
      code: 'invalid_file_body',
    });
    expect(captureError(() => validateImageUpload('image/png', Buffer.from('plain text')))).toMatchObject({
      statusCode: 400,
      code: 'invalid_file_signature',
    });
    expect(captureError(() => validateImageUpload('image/png', JPEG_BYTES))).toMatchObject({
      statusCode: 400,
      code: 'file_type_mismatch',
    });
    expect(
      captureError(() =>
        validateImageUpload('image/jpeg', Buffer.concat([PNG_BYTES, Buffer.alloc(2 * 1024 * 1024)]))
      )
    ).toMatchObject({ statusCode: 413, code: 'file_too_large' });
  });

  it('builds owner-scoped object paths from the user id and fixed bucket allowlist', () => {
    const avatar = buildUploadObjectPath('user-123', 'avatar', 'image/png');
    expect(avatar.bucket).toBe('avatars');
    expect(avatar.objectPath).toMatch(/^user-123\/avatar-[0-9a-f-]{36}\.png$/);

    const cover = buildUploadObjectPath('user-123', 'playlist-cover', 'image/webp');
    expect(cover.bucket).toBe('playlist-covers');
    expect(cover.objectPath).toMatch(/^user-123\/cover-[0-9a-f-]{36}\.webp$/);

    expect(captureError(() => buildUploadObjectPath('../other-user', 'avatar', 'image/png'))).toMatchObject({
      statusCode: 400,
      code: 'invalid_user_id',
    });
    expect(captureError(() => buildUploadObjectPath('user/with/slash', 'avatar', 'image/png'))).toMatchObject({
      statusCode: 400,
      code: 'invalid_user_id',
    });
  });
});

describe('Supabase Storage REST provider', () => {
  const config = {
    supabaseUrl: 'https://storage-test.supabase.co/',
    serviceRoleKey: 'fake-service-role-key-for-unit-tests',
  };

  it('uploads raw bytes to the fixed bucket URL and returns the public URL', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fakeFetch: StorageFetch = async (url, init) => {
      calls.push({ url, init });
      return new Response('{}', { status: 200 });
    };
    const provider = createSupabaseStorageProvider(config, fakeFetch);

    const result = await provider.uploadObject({
      bucket: 'avatars',
      objectPath: 'user-1/avatar-abc.png',
      contentType: 'image/png',
      body: PNG_BYTES,
    });

    expect(result.publicUrl).toBe(
      'https://storage-test.supabase.co/storage/v1/object/public/avatars/user-1/avatar-abc.png'
    );
    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.url).toBe(
      'https://storage-test.supabase.co/storage/v1/object/avatars/user-1/avatar-abc.png'
    );
    expect(call.init.method).toBe('POST');
    expect(call.init.headers).toEqual({
      Authorization: `Bearer ${config.serviceRoleKey}`,
      apikey: config.serviceRoleKey,
      'Content-Type': 'image/png',
      'x-upsert': 'false',
    });
    expect(call.init.body).toBe(PNG_BYTES);
  });

  it('rejects non-allowlisted buckets and unsafe paths before calling fetch', async () => {
    const fakeFetch = vi.fn<StorageFetch>();
    const provider = createSupabaseStorageProvider(config, fakeFetch);

    await expect(
      provider.uploadObject({
        bucket: 'other-bucket' as StorageBucket,
        objectPath: 'user-1/avatar.png',
        contentType: 'image/png',
        body: PNG_BYTES,
      })
    ).rejects.toMatchObject({ statusCode: 500, code: 'internal_error' });

    await expect(
      provider.uploadObject({
        bucket: 'avatars',
        objectPath: 'user-1/../other/avatar.png',
        contentType: 'image/png',
        body: PNG_BYTES,
      })
    ).rejects.toMatchObject({ statusCode: 500, code: 'internal_error' });

    expect(fakeFetch).not.toHaveBeenCalled();
  });

  it('maps non-2xx storage responses to a safe 502 without leaking upstream details', async () => {
    const upstreamSecret = 'upstream-internal-detail-should-not-leak';
    const provider = createSupabaseStorageProvider(config, async () =>
      new Response(upstreamSecret, { status: 403 })
    );

    let caught: unknown;
    try {
      await provider.uploadObject({
        bucket: 'avatars',
        objectPath: 'user-1/avatar.png',
        contentType: 'image/png',
        body: PNG_BYTES,
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(AppError);
    expect(caught).toMatchObject({
      statusCode: 502,
      code: 'storage_provider_error',
      message: 'Image storage is temporarily unavailable. Please try again.',
    });
    expect((caught as Error).message).not.toContain(upstreamSecret);
    expect((caught as Error).message).not.toContain(config.serviceRoleKey);
  });

  it('maps network failures to a safe 502', async () => {
    const provider = createSupabaseStorageProvider(config, async () => {
      throw new TypeError('network failure including secret details');
    });

    await expect(
      provider.uploadObject({
        bucket: 'playlist-covers',
        objectPath: 'user-1/cover.png',
        contentType: 'image/png',
        body: PNG_BYTES,
      })
    ).rejects.toMatchObject({
      statusCode: 502,
      code: 'storage_provider_error',
      message: 'Image storage is temporarily unavailable. Please try again.',
    });
  });
});
