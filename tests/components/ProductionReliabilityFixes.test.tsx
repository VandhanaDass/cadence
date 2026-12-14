import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AppErrorBoundary } from '@/components/common/AppErrorBoundary';
import { ToastProvider } from '@/components/feedback/ToastProvider';
import { MotionRoot } from '@/components/motion/MotionPrimitives';
import { AuthProvider } from '@/context/AuthContext';
import { LibraryProvider } from '@/context/LibraryContext';
import { PlayerProvider, usePlayer } from '@/context/PlayerContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { ListeningRoomPage } from '@/pages/social/ListeningRoomPage';
import { resetListeningHistoryCooldown } from '@/services/tracksService';
import type { PlayerTrack } from '@/types';

const ROOM_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TRACK_A = '22222222-2222-4222-8222-222222222222';
const TRACK_B = '33333333-3333-4333-8333-333333333333';

const mockState = vi.hoisted(() => ({
  playbackRpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
  historyInserts: [] as Array<{ user_id: string; track_id: string }>,
  postgresHandlers: new Map<string, (payload: unknown) => void>(),
  ytCallbacks: null as {
    onReady?: (e: { target: unknown }) => void;
    onStateChange?: (e: { target: unknown; data: number }) => void;
  } | null,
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

vi.mock('@/lib/youtubeIframeApi', async () => {
  const actual = await vi.importActual<typeof import('@/lib/youtubeIframeApi')>(
    '@/lib/youtubeIframeApi'
  );
  return {
    ...actual,
    loadYouTubeIframeApi: vi.fn(async () => ({
      Player: vi.fn(function (_el: HTMLElement, opts: { events?: typeof mockState.ytCallbacks }) {
        mockState.ytCallbacks = opts.events ?? null;
        const instance = {
          destroy: vi.fn(),
          loadVideoById: vi.fn(),
          cueVideoById: vi.fn(),
          playVideo: vi.fn(),
          pauseVideo: vi.fn(),
          seekTo: vi.fn(),
          setVolume: vi.fn(),
          mute: vi.fn(),
          unMute: vi.fn(),
          isMuted: () => false,
          getCurrentTime: () => 5,
          getDuration: () => 200,
          getPlayerState: () => 1,
        };
        queueMicrotask(() => opts.events?.onReady?.({ target: instance }));
        return instance;
      }),
      PlayerState: actual.YT_PLAYER_STATE,
    })),
  };
});

vi.mock('@/lib/supabase', () => {
  const makeChannel = (topic: string) => {
    const ch = {
      on: vi.fn((type: string, filter: { table?: string }, cb: (p: unknown) => void) => {
        if (type === 'postgres_changes' && filter?.table) {
          mockState.postgresHandlers.set(`${topic}:${filter.table}`, cb);
        }
        return ch;
      }),
      subscribe: vi.fn((cb?: (status: string) => void) => {
        queueMicrotask(() => cb?.('SUBSCRIBED'));
        return ch;
      }),
      send: vi.fn(async () => 'ok'),
      track: vi.fn(async () => 'ok'),
      untrack: vi.fn(async () => 'ok'),
      presenceState: () => ({ [USER_ID]: [{ user_id: USER_ID, is_listening: true }] }),
    };
    return ch;
  };

  return {
    setAuthSessionPersistence: vi.fn(),
    clearAuthSessionStorage: vi.fn(),
    getSupabaseClient: () => ({
      auth: {
        getUser: async () => ({ data: { user: { id: USER_ID, email: 'u@example.com' } }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
      },
      channel: vi.fn((t: string) => makeChannel(t)),
      removeChannel: vi.fn(async () => 'ok'),
      rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
        mockState.playbackRpcCalls.push({ fn, args });
        if (fn === 'update_room_playback_state') {
          return {
            data: {
              room_id: ROOM_ID,
              current_track_id: args.p_track_id ?? TRACK_A,
              playback_status: args.p_status ?? 'paused',
              playback_position: args.p_position ?? 0,
              server_timestamp: new Date().toISOString(),
              host_id: USER_ID,
              updated_by: USER_ID,
              state_version: 2,
            },
            error: null,
          };
        }
        if (fn === 'upsert_youtube_track') {
          return {
            data: { id: args.p_video_id === 'vidOne00001' ? TRACK_A : TRACK_B },
            error: null,
          };
        }
        if (fn === 'get_server_time') {
          return { data: new Date().toISOString(), error: null };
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
                    id: TRACK_A,
                    title: 'First YT Track',
                    artist_name: 'Artist A',
                    duration_seconds: 200,
                    genre: 'YouTube',
                    audio_url: 'https://www.youtube.com/watch?v=vidOne00001',
                    provider: 'youtube',
                    youtube_video_id: 'vidOne00001',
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
              eq: () => ({
                ...orderChain,
                maybeSingle: async () => ({
                  data: {
                    id: TRACK_A,
                    title: 'First YT Track',
                    artist_name: 'Artist A',
                    duration_seconds: 200,
                    genre: 'YouTube',
                    audio_url: 'https://www.youtube.com/watch?v=vidOne00001',
                    provider: 'youtube',
                    youtube_video_id: 'vidOne00001',
                    embeddable: true,
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'listening_history') {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: async () => ({ data: [], error: null }),
                }),
              }),
            }),
            insert: async (row: { user_id: string; track_id: string }) => {
              mockState.historyInserts.push(row);
              return { error: null };
            },
          };
        }
        if (table === 'rooms') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: ROOM_ID,
                    name: 'Reliability Room',
                    description: '',
                    artwork_url: null,
                    host_id: USER_ID,
                    room_type: 'audio',
                    is_public: true,
                    is_active: true,
                    invite_code: 'SYN-REL1',
                    max_members: 50,
                    theme_id: 'late-night',
                    created_at: new Date().toISOString(),
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'room_members') {
          return {
            select: () => ({
              eq: () => ({
                order: async () => ({
                  data: [
                    {
                      id: 'm1',
                      room_id: ROOM_ID,
                      user_id: USER_ID,
                      role: 'host',
                      joined_at: new Date().toISOString(),
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'room_state') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    room_id: ROOM_ID,
                    current_track_id: TRACK_A,
                    playback_status: 'paused',
                    playback_position: 0,
                    server_timestamp: new Date().toISOString(),
                    host_id: USER_ID,
                    state_version: 1,
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'room_queue') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: async () => ({ data: [], error: null }),
                }),
              }),
            }),
          };
        }
        if (table === 'profiles') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: USER_ID, username: 'host', display_name: 'Host', onboarding_completed: true },
                  error: null,
                }),
              }),
              in: async () => ({
                data: [{ id: USER_ID, username: 'host', display_name: 'Host', avatar_url: null }],
                error: null,
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: async () => ({ data: [], error: null }),
              }),
              maybeSingle: async () => ({ data: null, error: null }),
            }),
            or: () => ({
              order: async () => ({ data: [], error: null }),
            }),
            limit: async () => ({ data: [], error: null }),
          }),
        };
      },
    }),
  };
});

function CrashOnRender(): null {
  throw new Error('Simulated crash');
}

function MultiYouTubeHistoryHarness() {
  const { playTrack } = usePlayer();
  const yt1: PlayerTrack = {
    id: TRACK_A,
    title: 'First YT Track',
    artist: 'Artist A',
    album: 'YouTube Music',
    genre: 'YouTube',
    durationSeconds: 200,
    duration: '3:20',
    bpm: 0,
    artworkUrl: null,
    audioUrl: 'https://www.youtube.com/watch?v=vidOne00001',
    gradientFrom: '#ec4899',
    gradientTo: '#8b5cf6',
    provider: 'youtube',
    youtubeVideoId: 'vidOne00001',
    youtubeUrl: 'https://www.youtube.com/watch?v=vidOne00001',
    embeddable: true,
  };
  const yt2: PlayerTrack = {
    ...yt1,
    id: TRACK_B,
    title: 'Second YT Track',
    youtubeVideoId: 'vidTwo00002',
    audioUrl: 'https://www.youtube.com/watch?v=vidTwo00002',
    youtubeUrl: 'https://www.youtube.com/watch?v=vidTwo00002',
  };

  return (
    <div>
      <button type="button" onClick={() => playTrack(yt1, [yt1, yt2])}>
        Play YT 1
      </button>
      <button type="button" onClick={() => playTrack(yt2, [yt1, yt2])}>
        Play YT 2
      </button>
    </div>
  );
}

describe('Production Reliability & Scalability Regression Suite', () => {
  it('renders AppErrorBoundary fallback UI instead of white screen on uncaught errors', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <AppErrorBoundary>
        <CrashOnRender />
      </AppErrorBoundary>
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
    expect(screen.getByRole('alert')).toHaveTextContent('Simulated crash');
    spy.mockRestore();
  });

  it('records listening history for 2nd YouTube track without stale closure bug', async () => {
    mockState.historyInserts = [];
    resetListeningHistoryCooldown();

    render(
      <ThemeProvider>
        <MotionRoot>
          <ToastProvider>
            <AuthProvider>
              <LibraryProvider>
                <PlayerProvider>
                  <MemoryRouter>
                    <MultiYouTubeHistoryHarness />
                  </MemoryRouter>
                </PlayerProvider>
              </LibraryProvider>
            </AuthProvider>
          </ToastProvider>
        </MotionRoot>
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Play YT 1' }));
    await waitFor(() => expect(mockState.ytCallbacks).not.toBeNull());

    act(() => {
      mockState.ytCallbacks?.onStateChange?.({ target: { getDuration: () => 200 }, data: 1 });
    });
    await waitFor(() =>
      expect(mockState.historyInserts.some((h) => h.track_id === TRACK_A)).toBe(true)
    );

    fireEvent.click(screen.getByRole('button', { name: 'Play YT 2' }));
    act(() => {
      mockState.ytCallbacks?.onStateChange?.({ target: { getDuration: () => 200 }, data: 1 });
    });
    await waitFor(() =>
      expect(mockState.historyInserts.some((h) => h.track_id === TRACK_B)).toBe(true)
    );
  });

  it('debounces seek slider drags into a single RPC and avoids unmounting on silent room member refresh', async () => {
    mockState.playbackRpcCalls = [];

    render(
      <ThemeProvider>
        <MotionRoot>
          <ToastProvider>
            <AuthProvider>
              <LibraryProvider>
                <PlayerProvider>
                  <MemoryRouter initialEntries={[`/rooms/${ROOM_ID}`]}>
                    <Routes>
                      <Route path="/rooms/:roomId" element={<ListeningRoomPage />} />
                    </Routes>
                  </MemoryRouter>
                </PlayerProvider>
              </LibraryProvider>
            </AuthProvider>
          </ToastProvider>
        </MotionRoot>
      </ThemeProvider>
    );

    expect(await screen.findByRole('heading', { name: 'Reliability Room' })).toBeInTheDocument();

    // Preserves draft chat input while silent room_members updates arrive
    const chatInput = screen.getByLabelText('Room chat message') as HTMLInputElement;
    fireEvent.change(chatInput, { target: { value: 'Unsent draft message' } });

    const memberHandler = mockState.postgresHandlers.get(`room-sync:${ROOM_ID}:room_members`);
    act(() => {
      memberHandler?.({ new: { user_id: 'other-user' } });
    });

    await new Promise((r) => setTimeout(r, 450));
    expect((screen.getByLabelText('Room chat message') as HTMLInputElement).value).toBe(
      'Unsent draft message'
    );

    // Rapid slider scrubbing coalesces into 1 seek RPC
    const slider = screen.getByLabelText('Shared playback progress');
    for (const val of ['10', '20', '30', '40', '55']) {
      fireEvent.change(slider, { target: { value: val } });
    }
    await waitFor(() => {
      const seeks = mockState.playbackRpcCalls.filter(
        (c) => c.fn === 'update_room_playback_state'
      );
      expect(seeks).toHaveLength(1);
      expect(seeks[0].args.p_position).toBe(55);
    });
  });
});
