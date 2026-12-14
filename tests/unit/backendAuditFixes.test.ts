import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getRegisteredCatalogTracks,
  mapSupabaseTrackRow,
  registerCatalogTracks,
  supabaseMusicProvider,
} from '@/services/musicProvider';
import { fetchActivePublicRooms } from '@/services/roomsService';
import { recordListeningHistory, resetListeningHistoryCooldown } from '@/services/tracksService';

const YT_UUID = '55555555-5555-4555-8555-555555555555';

const spyState = vi.hoisted(() => ({
  roomEqCalls: [] as Array<[string, unknown]>,
  upsertCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
  insertedHistory: [] as Array<{ user_id: string; track_id: string }>,
}));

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
      getUser: vi.fn(async () => ({
        data: { user: { id: 'user-audit-1' } },
        error: null,
      })),
    },
    rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
      spyState.upsertCalls.push({ fn, args });
      if (fn === 'upsert_youtube_track') {
        return { data: { id: YT_UUID }, error: null };
      }
      return { data: null, error: null };
    }),
    from: (table: string) => {
      if (table === 'tracks') {
        const orderChain = {
          order: () => ({
            limit: async () => ({
              data: [
                {
                  id: YT_UUID,
                  title: 'Vaseegara',
                  artist_name: 'Bombay Jayashri',
                  artwork_url: 'https://i.ytimg.com/vi/ew1fKCWb_M4/hqdefault.jpg',
                  audio_url: 'https://www.youtube.com/watch?v=ew1fKCWb_M4',
                  duration_seconds: 295,
                  genre: 'YouTube · TA',
                  source_info: 'Official YouTube IFrame Player',
                  provider: 'youtube',
                  youtube_video_id: 'ew1fKCWb_M4',
                  embeddable: true,
                },
                {
                  id: '00000000-0000-4000-8000-000000000001',
                  title: 'Moonlit Cassette',
                  artist_name: 'Kaito & Solis',
                  artwork_url: null,
                  audio_url: '/audio/moonlit-cassette.wav',
                  duration_seconds: 16,
                  genre: 'Lo-Fi Beats',
                  source_info: 'Self-Created Original Synth WAV',
                  provider: 'html5',
                  youtube_video_id: null,
                  embeddable: true,
                },
              ],
              error: null,
            }),
          }),
        };
        return {
          select: () => ({
            ...orderChain,
            eq: () => orderChain,
          }),
        };
      }
      if (table === 'artists' || table === 'genres') {
        return { select: () => ({ limit: async () => ({ data: [], error: null }) }) };
      }
      if (table === 'playlists') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: async () => ({ data: [], error: null }),
              }),
            }),
          }),
        };
      }
      if (table === 'rooms') {
        const chain: Record<string, unknown> = {
          eq: (col: string, val: unknown) => {
            spyState.roomEqCalls.push([col, val]);
            return chain;
          },
          order: () => ({
            limit: async () => ({ data: [], error: null }),
          }),
        };
        return { select: () => chain };
      }
      if (table === 'listening_history') {
        return {
          insert: async (row: { user_id: string; track_id: string }) => {
            spyState.insertedHistory.push(row);
            return { error: null };
          },
        };
      }
      return {
        select: () => ({ limit: async () => ({ data: [], error: null }) }),
      };
    },
  }),
}));

describe('Backend Audit Regression Checks', () => {
  beforeEach(() => {
    spyState.roomEqCalls = [];
    spyState.upsertCalls = [];
    spyState.insertedHistory = [];
    resetListeningHistoryCooldown();
  });

  it('preserves YouTube provider metadata in row mapping while excluding user YouTube tracks from public discovery', async () => {
    const mapped = mapSupabaseTrackRow({
      id: YT_UUID,
      title: 'Vaseegara',
      artist_name: 'Bombay Jayashri',
      artwork_url: 'https://i.ytimg.com/vi/ew1fKCWb_M4/hqdefault.jpg',
      audio_url: 'https://www.youtube.com/watch?v=ew1fKCWb_M4',
      duration_seconds: 295,
      genre: 'YouTube · TA',
      source_info: 'Official YouTube IFrame Player',
      provider: 'youtube',
      youtube_video_id: 'ew1fKCWb_M4',
      embeddable: true,
    });
    expect(mapped).toMatchObject({
      id: YT_UUID,
      provider: 'youtube',
      youtubeVideoId: 'ew1fKCWb_M4',
      youtubeUrl: 'https://www.youtube.com/watch?v=ew1fKCWb_M4',
      embeddable: true,
    });

    const catalogue = await supabaseMusicProvider.loadCatalogue();
    expect(catalogue.source).toBe('supabase');
    expect(catalogue.tracks.some((t) => t.id === YT_UUID)).toBe(false);
    expect(catalogue.tracks.map((t) => t.id)).toContain('00000000-0000-4000-8000-000000000001');
  });

  it('filters fetchActivePublicRooms strictly by is_public=true', async () => {
    await fetchActivePublicRooms();
    expect(spyState.roomEqCalls).toContainEqual(['is_public', true]);
    expect(spyState.roomEqCalls).toContainEqual(['is_active', true]);
    expect(spyState.roomEqCalls).toContainEqual(['room_type', 'audio']);
  });

  it('persists authenticated YouTube track listening history via upsert_youtube_track', async () => {
    await recordListeningHistory('yt:ew1fKCWb_M4', {
      id: 'yt:ew1fKCWb_M4',
      title: 'Vaseegara',
      artist: 'Bombay Jayashri',
      album: 'YouTube Music',
      genre: 'YouTube · TA',
      durationSeconds: 295,
      duration: '4:55',
      bpm: 0,
      artworkUrl: 'https://i.ytimg.com/vi/ew1fKCWb_M4/hqdefault.jpg',
      audioUrl: 'https://www.youtube.com/watch?v=ew1fKCWb_M4',
      gradientFrom: '#7c3aed',
      gradientTo: '#0284c7',
      provider: 'youtube',
      youtubeVideoId: 'ew1fKCWb_M4',
      youtubeUrl: 'https://www.youtube.com/watch?v=ew1fKCWb_M4',
      embeddable: true,
    });

    expect(spyState.upsertCalls.some((c) => c.fn === 'upsert_youtube_track')).toBe(true);
    expect(spyState.insertedHistory).toEqual([
      expect.objectContaining({ user_id: 'user-audit-1', track_id: YT_UUID }),
    ]);
  });

  it('registers persisted YouTube tracks for immediate Library and Favourites visibility', () => {
    const mapped = mapSupabaseTrackRow({
      id: YT_UUID,
      title: 'Vaseegara',
      artist_name: 'Bombay Jayashri',
      artwork_url: 'https://i.ytimg.com/vi/ew1fKCWb_M4/hqdefault.jpg',
      audio_url: 'https://www.youtube.com/watch?v=ew1fKCWb_M4',
      duration_seconds: 295,
      genre: 'YouTube · TA',
      provider: 'youtube',
      youtube_video_id: 'ew1fKCWb_M4',
      embeddable: true,
    });
    registerCatalogTracks([mapped]);
    expect(getRegisteredCatalogTracks()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: YT_UUID,
          title: 'Vaseegara',
          youtubeVideoId: 'ew1fKCWb_M4',
        }),
      ])
    );
  });
});
