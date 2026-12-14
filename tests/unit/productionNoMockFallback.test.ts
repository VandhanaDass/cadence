import { describe, expect, it, vi } from 'vitest';
import { supabaseMusicProvider } from '@/services/musicProvider';
import { fetchActivePublicRooms, fetchRoomDetail } from '@/services/roomsService';
import { fetchPublicWatchParties, fetchWatchPartyDetail } from '@/services/watchPartyService';
import { loadLibrarySnapshot } from '@/services/libraryService';

vi.mock('@/lib/env', async () => {
  const actual = await vi.importActual<typeof import('@/lib/env')>('@/lib/env');
  return {
    ...actual,
    isSupabaseConfigured: true,
    allowDemoMode: false,
    isProductionMissingSupabase: false,
  };
});

vi.mock('@/lib/supabase', () => ({
  getSupabaseClient: () => ({
    auth: {
      getUser: vi.fn(async () => ({ data: { user: { id: 'user-prod-1' } }, error: null })),
    },
    from: (table: string) => {
      if (table === 'tracks') {
        const tracksOrderChain = {
          order: () => ({
            limit: async () => ({ data: [], error: null }),
          }),
        };
        return {
          select: () => ({
            ...tracksOrderChain,
            eq: () => tracksOrderChain,
          }),
        };
      }
      if (table === 'artists' || table === 'genres') {
        return {
          select: () => ({
            limit: async () => ({ data: [], error: null }),
          }),
        };
      }
      const makeChain = (): Record<string, unknown> => {
        const chain: Record<string, unknown> = {
          eq: () => chain,
          or: () => ({
            order: async () => ({ data: null, error: new Error('Simulated DB error') }),
          }),
          order: () => ({
            limit: async () => ({ data: null, error: new Error('Simulated DB error') }),
          }),
        };
        return chain;
      };
      return {
        select: () => makeChain(),
      };
    },
  }),
}));

describe('Production Mode never falls back silently to mock data', () => {
  it('returns honest empty supabase catalogue instead of sample tracks/playlists', async () => {
    const data = await supabaseMusicProvider.loadCatalogue();
    expect(data.source).toBe('supabase');
    expect(data.tracks).toEqual([]);
    expect(data.playlists).toEqual([]);
  });

  it('throws real errors instead of returning SAMPLE_ROOMS or SAMPLE_WATCH_PARTIES', async () => {
    await expect(fetchActivePublicRooms()).rejects.toThrow(/Simulated DB error|Unable to load/i);
    await expect(fetchPublicWatchParties()).rejects.toThrow(/Simulated DB error|Unable to load/i);
    await expect(fetchRoomDetail('demo-midnight-lofi')).rejects.toThrow(/Demo Mode/i);
    await expect(fetchWatchPartyDetail('demo-party')).rejects.toThrow(/Demo Mode/i);
  });

  it('throws on authenticated Supabase library errors instead of returning local SAMPLE_PLAYLISTS', async () => {
    await expect(loadLibrarySnapshot()).rejects.toThrow(/Simulated DB error|Unable to load/i);
  });
});
