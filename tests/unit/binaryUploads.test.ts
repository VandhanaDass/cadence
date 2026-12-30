import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const envMocks = vi.hoisted(() => ({
  apiUrl: 'http://localhost:4000',
  isBackendConfigured: true,
  isSupabaseConfigured: true,
}));

const supabaseMocks = vi.hoisted(() => ({
  getSupabaseClient: vi.fn<() => unknown>(() => null),
}));

vi.mock('@/lib/env', () => ({
  env: {
    get apiUrl() {
      return envMocks.apiUrl;
    },
  },
  get isBackendConfigured() {
    return envMocks.isBackendConfigured;
  },
  get isSupabaseConfigured() {
    return envMocks.isSupabaseConfigured;
  },
  allowDemoMode: true,
}));

vi.mock('@/lib/supabase', () => ({
  getSupabaseClient: () => supabaseMocks.getSupabaseClient(),
}));

import { apiRequest, ApiError, clearAuthTokens, setAuthTokens } from '@/lib/apiClient';
import { uploadUserAvatar } from '@/services/avatarStorage';
import { uploadPlaylistCoverImage } from '@/services/libraryService';

describe('Phase 2 binary upload integration', () => {
  beforeEach(() => {
    envMocks.isBackendConfigured = true;
    envMocks.isSupabaseConfigured = true;
    supabaseMocks.getSupabaseClient.mockReturnValue(null);
    clearAuthTokens();
    setAuthTokens('access-token-1', 'refresh-token-1');
  });

  afterEach(() => {
    clearAuthTokens();
    vi.restoreAllMocks();
  });

  it('sends binary File/Blob bodies directly to fetch with Content-Type and preserves JSON serialization', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ saved: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    const file = new File([new Uint8Array([137, 80, 78, 71])], 'cover.png', { type: 'image/png' });
    await apiRequest('/api/uploads/avatar', {
      method: 'POST',
      headers: { 'Content-Type': file.type },
      body: file,
    });

    const [binUrl, binInit] = fetchSpy.mock.calls[0]!;
    expect(binUrl).toBe('http://localhost:4000/api/uploads/avatar');
    expect(binInit?.body).toBe(file);
    expect(binInit?.headers).toMatchObject({
      'Content-Type': 'image/png',
      Authorization: 'Bearer access-token-1',
    });

    await apiRequest('/api/profile', {
      method: 'PATCH',
      body: { displayName: 'Cadence User' },
    });

    const [, jsonInit] = fetchSpy.mock.calls[1]!;
    expect(jsonInit?.body).toBe(JSON.stringify({ displayName: 'Cadence User' }));
    expect(jsonInit?.headers).toMatchObject({
      'Content-Type': 'application/json',
      Authorization: 'Bearer access-token-1',
    });
  });

  it('preserves binary bytes and Content-Type across a 401 refresh-and-retry', async () => {
    const file = new File([new Uint8Array([1, 2, 3, 4])], 'avatar.webp', { type: 'image/webp' });
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'unauthorized', message: 'Expired' }), {
          status: 401,
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ accessToken: 'access-token-2', refreshToken: 'refresh-token-2' }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ avatarUrl: 'https://cdn.example/avatar.webp' }), {
          status: 200,
        })
      );

    const res = await apiRequest<{ avatarUrl: string }>('/api/uploads/avatar', {
      method: 'POST',
      headers: { 'Content-Type': file.type },
      body: file,
    });

    expect(res.avatarUrl).toBe('https://cdn.example/avatar.webp');
    expect(fetchSpy).toHaveBeenCalledTimes(3);

    const [, retryInit] = fetchSpy.mock.calls[2]!;
    expect(retryInit?.body).toBe(file);
    expect(retryInit?.headers).toMatchObject({
      'Content-Type': 'image/webp',
      Authorization: 'Bearer access-token-2',
    });
  });

  it('uploads avatar and playlist cover bytes to backend endpoints and returns URLs', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ avatarUrl: 'https://cdn.example/u1/avatar.jpg' }), {
          status: 200,
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ coverUrl: 'https://cdn.example/u1/cover.gif' }), {
          status: 200,
        })
      );

    const avatarFile = new File([new Uint8Array([10, 20])], 'me.jpg', { type: 'image/jpeg' });
    const avatarRes = await uploadUserAvatar('user-1', avatarFile);
    expect(avatarRes).toEqual({
      avatarUrl: 'https://cdn.example/u1/avatar.jpg',
      storageMode: 'supabase',
    });
    expect(fetchSpy.mock.calls[0]?.[0]).toBe('http://localhost:4000/api/uploads/avatar');
    expect(fetchSpy.mock.calls[0]?.[1]?.body).toBe(avatarFile);
    expect(fetchSpy.mock.calls[0]?.[1]?.headers).toMatchObject({ 'Content-Type': 'image/jpeg' });

    const coverFile = new File([new Uint8Array([30, 40])], 'mix.gif', { type: 'image/gif' });
    const coverUrl = await uploadPlaylistCoverImage('user-1', coverFile);
    expect(coverUrl).toBe('https://cdn.example/u1/cover.gif');
    expect(fetchSpy.mock.calls[1]?.[0]).toBe('http://localhost:4000/api/uploads/playlist-cover');
    expect(fetchSpy.mock.calls[1]?.[1]?.body).toBe(coverFile);
    expect(fetchSpy.mock.calls[1]?.[1]?.headers).toMatchObject({ 'Content-Type': 'image/gif' });
  });

  it('propagates backend 400, 413, and 503 upload errors cleanly', async () => {
    const file = new File([new Uint8Array([1, 2])], 'a.png', { type: 'image/png' });

    for (const [status, code, message] of [
      [400, 'invalid_file_type', 'Unsupported image type.'],
      [413, 'payload_too_large', 'Image exceeds 2 MB limit.'],
      [503, 'storage_not_configured', 'Storage is not configured.'],
    ] as const) {
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(JSON.stringify({ error: code, message }), { status })
      );

      let caught: unknown;
      try {
        await uploadUserAvatar('user-1', file);
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(ApiError);
      expect((caught as ApiError).status).toBe(status);
      expect((caught as ApiError).code).toBe(code);
      expect((caught as ApiError).message).toBe(message);
    }
  });

  it('rejects zero-byte avatar and playlist cover files before calling fetch', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const emptyFile = new File([], 'empty.png', { type: 'image/png' });

    await expect(uploadUserAvatar('user-1', emptyFile)).rejects.toThrow(/empty/i);
    await expect(uploadPlaylistCoverImage('user-1', emptyFile)).rejects.toThrow(/empty/i);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('preserves legacy Supabase and Demo Mode upload paths when backend is not configured', async () => {
    envMocks.isBackendConfigured = false;
    envMocks.isSupabaseConfigured = false;

    const demoFile = new File(['demo-image'], 'demo.png', { type: 'image/png' });
    const demoAvatar = await uploadUserAvatar('demo-user', demoFile);
    expect(demoAvatar.storageMode).toBe('demo-local');
    expect(demoAvatar.avatarUrl).toMatch(/^data:image\/png;base64,/);

    const demoCover = await uploadPlaylistCoverImage(null, demoFile);
    expect(demoCover).toMatch(/^data:image\/png;base64,/);

    // Legacy Supabase direct storage path
    envMocks.isSupabaseConfigured = true;
    const uploadMock = vi.fn().mockResolvedValue({ error: null });
    const getPublicUrlMock = vi.fn().mockReturnValue({
      data: { publicUrl: 'https://supabase.example/storage/v1/object/public/avatars/u1/a.png' },
    });
    supabaseMocks.getSupabaseClient.mockReturnValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } } }) },
      storage: { from: vi.fn().mockReturnValue({ upload: uploadMock, getPublicUrl: getPublicUrlMock }) },
    });

    const supaRes = await uploadUserAvatar('u1', demoFile);
    expect(supaRes).toEqual({
      avatarUrl: 'https://supabase.example/storage/v1/object/public/avatars/u1/a.png',
      storageMode: 'supabase',
    });
    expect(uploadMock).toHaveBeenCalledTimes(1);
  });
});
