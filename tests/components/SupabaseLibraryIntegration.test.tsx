import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { LibraryProvider, useLibrary } from '@/context/LibraryContext';
import { PlayerProvider } from '@/context/PlayerContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { ToastProvider } from '@/components/feedback/ToastProvider';
import { MotionRoot } from '@/components/motion/MotionPrimitives';
import { LibraryPage } from '@/pages/app/LibraryPage';
import { PlaylistsPage } from '@/pages/app/PlaylistsPage';
import { PlaylistDetailPage } from '@/pages/app/PlaylistDetailPage';
import { recordListeningHistory, resetListeningHistoryCooldown } from '@/services/tracksService';
import { addTrackToPlaylistRecord, saveSavedTrackToggle } from '@/services/libraryService';

type AuthCallback = (event: string, session: { user: { id: string; email: string } } | null) => void;

const TRACK_1 = '00000000-0000-4000-8000-000000000001';
const TRACK_2 = '00000000-0000-4000-8000-000000000002';

const dbState = {
  user: null as { id: string; email: string } | null,
  authCallback: null as AuthCallback | null,
  favorites: [] as string[],
  savedTracks: [] as string[],
  history: [] as string[],
  playlists: [] as Array<{
    id: string;
    user_id: string;
    name: string;
    description: string;
    cover_url: string | null;
    is_public: boolean;
    created_at: string;
    updated_at: string;
    playlist_tracks: Array<{ track_id: string; position: number }>;
  }>,
};

const rpcSpy = vi.fn(async (fn: string, args: Record<string, unknown>) => {
  if (fn === 'add_playlist_track') {
    const pl = dbState.playlists.find((p) => p.id === args.p_playlist_id);
    if (!pl) return { data: null, error: new Error('Playlist not found') };
    const tid = String(args.p_track_id);
    if (!pl.playlist_tracks.some((t) => t.track_id === tid)) {
      pl.playlist_tracks.push({ track_id: tid, position: pl.playlist_tracks.length });
    }
    return { data: pl.playlist_tracks.map((t) => t.track_id), error: null };
  }
  if (fn === 'remove_playlist_track') {
    const pl = dbState.playlists.find((p) => p.id === args.p_playlist_id);
    if (!pl) return { data: null, error: new Error('Playlist not found') };
    pl.playlist_tracks = pl.playlist_tracks
      .filter((t) => t.track_id !== args.p_track_id)
      .map((t, idx) => ({ ...t, position: idx }));
    return { data: pl.playlist_tracks.map((t) => t.track_id), error: null };
  }
  if (fn === 'reorder_playlist_tracks') {
    const pl = dbState.playlists.find((p) => p.id === args.p_playlist_id);
    if (!pl) return { data: null, error: new Error('Playlist not found') };
    const ordered = (args.p_ordered_track_ids as string[]) ?? [];
    pl.playlist_tracks = ordered.map((track_id, position) => ({ track_id, position }));
    return { data: ordered, error: null };
  }
  return { data: null, error: null };
});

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
  setAuthSessionPersistence: vi.fn(),
  clearAuthSessionStorage: vi.fn(),
  getSupabaseClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: dbState.user }, error: null }),
      signOut: async () => {
        dbState.user = null;
        dbState.authCallback?.('SIGNED_OUT', null);
        return { error: null };
      },
      onAuthStateChange: (cb: AuthCallback) => {
        dbState.authCallback = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    },
    rpc: rpcSpy,
    from: (table: string) => {
      if (table === 'tracks') {
        const tracksOrder = {
          order: () => ({
            limit: async () => ({
              data: [
                {
                  id: TRACK_1,
                  title: 'Moonlit Cassette',
                  artist_name: 'Kaito & Solis',
                  artwork_url: null,
                  audio_url: '/audio/moonlit-cassette.wav',
                  duration_seconds: 16,
                  genre: 'Lo-Fi Beats',
                  source_info: 'Supabase Catalogue',
                },
                {
                  id: TRACK_2,
                  title: 'Orbital Drift',
                  artist_name: 'Vesper Wave',
                  artwork_url: null,
                  audio_url: '/audio/orbital-drift.wav',
                  duration_seconds: 16,
                  genre: 'Synthwave',
                  source_info: 'Supabase Catalogue',
                },
              ],
              error: null,
            }),
          }),
        };
        return {
          select: () => ({
            ...tracksOrder,
            eq: () => tracksOrder,
          }),
        };
      }
      if (table === 'artists' || table === 'genres') {
        return { select: () => ({ limit: async () => ({ data: [], error: null }) }) };
      }
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: dbState.user
                  ? { id: dbState.user.id, username: 'tester', display_name: 'Tester', bio: '', onboarding_completed: true, favorite_genres: [] }
                  : null,
                error: null,
              }),
            }),
            in: async () => ({ data: [{ id: 'user-1', display_name: 'Tester', username: 'tester' }], error: null }),
          }),
        };
      }
      if (table === 'user_settings') {
        return {
          select: () => ({
            eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
          }),
        };
      }
      if (table === 'favorites') {
        return {
          select: () => ({
            eq: async () => ({ data: dbState.favorites.map((track_id) => ({ track_id })), error: null }),
          }),
          upsert: async (row: { track_id: string }) => {
            if (!dbState.favorites.includes(row.track_id)) dbState.favorites.unshift(row.track_id);
            return { error: null };
          },
          delete: () => ({
            eq: () => ({
              eq: async (_c: string, val: string) => {
                dbState.favorites = dbState.favorites.filter((id) => id !== val);
                return { error: null };
              },
            }),
          }),
        };
      }
      if (table === 'saved_tracks') {
        return {
          select: () => ({
            eq: () => ({
              order: async () => ({ data: dbState.savedTracks.map((track_id) => ({ track_id })), error: null }),
              then: (res: (v: unknown) => void) =>
                res({ data: dbState.savedTracks.map((track_id) => ({ track_id })), error: null }),
            }),
          }),
          upsert: async (row: { track_id: string }) => {
            if (!dbState.savedTracks.includes(row.track_id)) dbState.savedTracks.unshift(row.track_id);
            return { error: null };
          },
          delete: () => ({
            eq: () => ({
              eq: async (_c: string, val: string) => {
                dbState.savedTracks = dbState.savedTracks.filter((id) => id !== val);
                return { error: null };
              },
            }),
          }),
        };
      }
      if (table === 'listening_history') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: async () => ({ data: dbState.history.map((track_id) => ({ track_id })), error: null }),
              }),
            }),
          }),
          insert: async (row: { track_id: string }) => {
            dbState.history.unshift(row.track_id);
            return { error: null };
          },
        };
      }
      if (table === 'playlists') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: async () => ({ data: [], error: null }),
              }),
            }),
            or: () => ({
              order: async () => ({ data: dbState.playlists, error: null }),
            }),
          }),
          insert: (row: { user_id: string; name: string; description: string; cover_url: string | null; is_public: boolean }) => ({
            select: () => ({
              single: async () => {
                const created = {
                  id: `pl-${dbState.playlists.length + 1}`,
                  ...row,
                  created_at: new Date().toISOString(),
                  updated_at: new Date().toISOString(),
                  playlist_tracks: [],
                };
                dbState.playlists.unshift(created);
                return { data: created, error: null };
              },
            }),
          }),
          update: (patch: { name: string; description: string; cover_url: string | null; is_public: boolean }) => ({
            eq: (col1: string, pid: string) => ({
              eq: async (_col2: string, uid: string) => {
                dbState.playlists = dbState.playlists.map((p) =>
                  p.id === pid && p.user_id === uid && col1 === 'id' ? { ...p, ...patch } : p
                );
                return { error: null };
              },
            }),
          }),
          delete: () => ({
            eq: (_col1: string, pid: string) => ({
              eq: async (_col2: string, uid: string) => {
                dbState.playlists = dbState.playlists.filter((p) => !(p.id === pid && p.user_id === uid));
                return { error: null };
              },
            }),
          }),
        };
      }
      return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      };
    },
  }),
}));

function AuthLibraryProbe() {
  const { signOut } = useAuth();
  const { storageMode, savedTrackIds, playlists, toggleSavedTrack } = useLibrary();
  return (
    <div>
      <span data-testid="storage-mode">{storageMode}</span>
      <span data-testid="saved-count">{savedTrackIds.size}</span>
      <span data-testid="playlist-count">{playlists.length}</span>
      <button type="button" onClick={() => void toggleSavedTrack(TRACK_1)}>
        Save Track One
      </button>
      <button type="button" onClick={() => void signOut()}>
        Sign Out Probe
      </button>
    </div>
  );
}

function renderApp(initialPath: string) {
  return render(
    <ThemeProvider>
      <MotionRoot>
        <ToastProvider>
          <AuthProvider>
            <PlayerProvider>
              <LibraryProvider>
                <MemoryRouter initialEntries={[initialPath]}>
                  <AuthLibraryProbe />
                  <Routes>
                    <Route path="/library" element={<LibraryPage />} />
                    <Route path="/playlists" element={<PlaylistsPage />} />
                    <Route path="/playlists/:playlistId" element={<PlaylistDetailPage />} />
                  </Routes>
                </MemoryRouter>
              </LibraryProvider>
            </PlayerProvider>
          </AuthProvider>
        </ToastProvider>
      </MotionRoot>
    </ThemeProvider>
  );
}

describe('Mocked Supabase Library, Playlists, Saved Tracks & History Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    resetListeningHistoryCooldown();
    dbState.user = { id: 'user-1', email: 'tester@cadence.app' };
    dbState.favorites = [];
    dbState.savedTracks = [TRACK_2];
    dbState.history = [];
    dbState.playlists = [];
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads Supabase saved_tracks, saves/unsaves without duplicates, and clears user data on logout', async () => {
    renderApp('/library');

    await waitFor(() => expect(screen.getByTestId('storage-mode')).toHaveTextContent('supabase'));
    await waitFor(() => expect(screen.getByTestId('saved-count')).toHaveTextContent('1'));

    fireEvent.click(screen.getByRole('button', { name: 'Save Track One' }));
    await waitFor(() => expect(screen.getByTestId('saved-count')).toHaveTextContent('2'));
    expect(dbState.savedTracks).toEqual([TRACK_1, TRACK_2]);

    // Logout clears authenticated user's in-memory library state cleanly
    fireEvent.click(screen.getByRole('button', { name: 'Sign Out Probe' }));
    await waitFor(() => expect(screen.getByTestId('saved-count')).toHaveTextContent('0'));
    expect(screen.getByTestId('playlist-count')).toHaveTextContent('0');
  });

  it('creates, edits, adds/reorders/removes tracks via RPCs, and deletes a Supabase playlist', async () => {
    renderApp('/playlists');

    await waitFor(() => expect(screen.getByText('Synced to Supabase')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Create Playlist' }));
    fireEvent.change(screen.getByLabelText('Playlist name'), { target: { value: 'Supabase Mix' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Playlist' }));

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Supabase Mix')
    );

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Supabase Mix v2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Supabase Mix v2')
    );

    fireEvent.click(screen.getByRole('button', { name: 'Add Moonlit Cassette to Supabase Mix v2' }));
    await waitFor(() => expect(screen.getByText('Playlist Tracks (1)')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Add Orbital Drift to Supabase Mix v2' }));
    await waitFor(() => expect(screen.getByText('Playlist Tracks (2)')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Move Orbital Drift up' }));
    await waitFor(() =>
      expect(rpcSpy).toHaveBeenCalledWith('reorder_playlist_tracks', {
        p_playlist_id: 'pl-1',
        p_ordered_track_ids: [TRACK_2, TRACK_1],
      })
    );

    fireEvent.click(screen.getByRole('button', { name: 'Remove Orbital Drift from playlist' }));
    await waitFor(() =>
      expect(rpcSpy).toHaveBeenCalledWith('remove_playlist_track', {
        p_playlist_id: 'pl-1',
        p_track_id: TRACK_2,
      })
    );

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Delete' }));
    await waitFor(
      () => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('My Playlists'),
      { timeout: 4000 }
    );
    expect(dbState.playlists).toHaveLength(0);
  }, 15000);

  it('rejects YouTube non-UUID IDs in Supabase library writes and deduplicates rapid listening history', async () => {
    await expect(
      saveSavedTrackToggle('yt:dQw4w9WgXcQ', false, 'supabase', 'user-1')
    ).rejects.toThrow(/Supabase catalogue tracks/i);
    await expect(
      addTrackToPlaylistRecord('pl-1', 'yt:dQw4w9WgXcQ', [], 'supabase')
    ).rejects.toThrow(/Supabase catalogue tracks/i);

    await recordListeningHistory(TRACK_1);
    await recordListeningHistory(TRACK_1); // Rapid repeat within cooldown is deduplicated
    expect(dbState.history).toEqual([TRACK_1]);
  });
});
