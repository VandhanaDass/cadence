import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProtectedRoute } from '@/App';
import { ToastProvider } from '@/components/feedback/ToastProvider';
import { MotionRoot } from '@/components/motion/MotionPrimitives';
import { AuthProvider } from '@/context/AuthContext';
import { LibraryProvider } from '@/context/LibraryContext';
import { PlayerProvider } from '@/context/PlayerContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { ListeningRoomPage } from '@/pages/social/ListeningRoomPage';
import {
  createListeningRoom,
  joinRoomByIdOrLink,
  parseRoomJoinInput,
} from '@/services/roomsService';

const ROOM_UUID = '11111111-1111-4111-8111-111111111111';
const TRACK_UUID = '22222222-2222-4222-8222-222222222222';
const TRACK2_UUID = '33333333-3333-4333-8333-333333333333';
const YT_TRACK_UUID = '44444444-4444-4444-8444-444444444444';
const HOST_UUID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const MEMBER_UUID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const mockState = vi.hoisted(() => ({
  authenticated: true,
  currentUserId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  allowPrivateAccess: true,
  playbackVersion: 1,
  broadcastHandlers: new Map<string, (arg: { payload: unknown }) => void>(),
  presenceSyncHandlers: [] as Array<() => void>,
  channelSend: vi.fn(async () => 'ok'),
  channelTrack: vi.fn(async () => 'ok'),
  rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
  insertedMessages: [] as Array<Record<string, unknown>>,
  insertedDedications: [] as Array<Record<string, unknown>>,
  queueRowsOverride: null as unknown[] | null,
  ytPlayerCalls: {
    loadVideoById: vi.fn(),
    cueVideoById: vi.fn(),
    playVideo: vi.fn(),
    pauseVideo: vi.fn(),
    seekTo: vi.fn(),
  },
}));

vi.mock('@/lib/env', async () => {
  const actual = await vi.importActual<typeof import('@/lib/env')>('@/lib/env');
  return {
    ...actual,
    isSupabaseConfigured: true,
    allowDemoMode: false,
    isProductionMissingSupabase: false,
    hasYouTubeSearchProxy: true,
    youtubeSearchEndpoint: 'https://example.supabase.co/functions/v1/youtube-search',
  };
});

vi.mock('@/lib/youtubeIframeApi', async () => {
  const actual = await vi.importActual<typeof import('@/lib/youtubeIframeApi')>(
    '@/lib/youtubeIframeApi'
  );
  return {
    ...actual,
    loadYouTubeIframeApi: vi.fn(async () => ({
      Player: vi.fn(function (
        _el: HTMLElement,
        opts: { events?: { onReady?: (e: { target: unknown }) => void } }
      ) {
        const instance = {
          destroy: vi.fn(),
          loadVideoById: mockState.ytPlayerCalls.loadVideoById,
          cueVideoById: mockState.ytPlayerCalls.cueVideoById,
          playVideo: mockState.ytPlayerCalls.playVideo,
          pauseVideo: mockState.ytPlayerCalls.pauseVideo,
          seekTo: mockState.ytPlayerCalls.seekTo,
          setVolume: vi.fn(),
          mute: vi.fn(),
          unMute: vi.fn(),
          isMuted: () => false,
          getCurrentTime: () => 25,
          getDuration: () => 210,
          getPlayerState: () => 1,
          getVideoData: () => ({ title: 'Synced YT Track', video_id: 'dQw4w9WgXcQ' }),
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
      on: vi.fn((type: string, filter: { event?: string }, cb: (arg: unknown) => void) => {
        if (type === 'broadcast' && filter?.event) {
          mockState.broadcastHandlers.set(`${topic}:${filter.event}`, cb as (arg: { payload: unknown }) => void);
        }
        if (type === 'presence' && filter?.event === 'sync') {
          mockState.presenceSyncHandlers.push(cb as () => void);
        }
        return ch;
      }),
      subscribe: vi.fn((cb?: (status: string) => void) => {
        queueMicrotask(() => {
          cb?.('SUBSCRIBED');
          mockState.presenceSyncHandlers.forEach((fn) => fn());
        });
        return ch;
      }),
      track: mockState.channelTrack,
      untrack: vi.fn(async () => 'ok'),
      send: mockState.channelSend,
      presenceState: vi.fn(() => ({
        [HOST_UUID]: [{ user_id: HOST_UUID, is_listening: true }],
        [MEMBER_UUID]: [{ user_id: MEMBER_UUID, is_listening: true }],
      })),
    };
    return ch;
  };

  return {
    getSupabaseClient: () => ({
      auth: {
        getSession: vi.fn(async () => ({
          data: {
            session: mockState.authenticated
              ? {
                  user: {
                    id: mockState.currentUserId,
                    email: 'member@cadence.test',
                    user_metadata: { display_name: 'Aria Chen', username: 'ariachen' },
                  },
                }
              : null,
          },
          error: null,
        })),
        getUser: vi.fn(async () => ({
          data: {
            user: mockState.authenticated
              ? {
                  id: mockState.currentUserId,
                  email: 'member@cadence.test',
                  user_metadata: { display_name: 'Aria Chen', username: 'ariachen' },
                }
              : null,
          },
          error: null,
        })),
        onAuthStateChange: vi.fn(() => ({
          data: { subscription: { unsubscribe: vi.fn() } },
        })),
      },
      channel: vi.fn((topic: string) => makeChannel(topic)),
      removeChannel: vi.fn(async () => 'ok'),
      rpc: vi.fn(async (fn: string, args: Record<string, unknown> = {}) => {
        mockState.rpcCalls.push({ fn, args });
        if (fn === 'get_server_time') {
          return { data: new Date().toISOString(), error: null };
        }
        if (fn === 'create_listening_room') {
          return {
            data: {
              id: ROOM_UUID,
              name: args.p_name,
              description: args.p_description ?? '',
              artwork_url: null,
              host_id: mockState.currentUserId,
              is_public: args.p_is_public,
              is_active: true,
              invite_code: 'SYN-LIVE01',
              max_members: args.p_max_members,
              theme_id: args.p_theme_id ?? 'late-night',
              created_at: new Date().toISOString(),
            },
            error: null,
          };
        }
        if (fn === 'join_room_by_identifier') {
          return { data: { id: ROOM_UUID }, error: null };
        }
        if (fn === 'upsert_youtube_track') {
          return { data: { id: YT_TRACK_UUID }, error: null };
        }
        if (fn === 'update_room_playback_state') {
          mockState.playbackVersion += 1;
          return {
            data: {
              room_id: ROOM_UUID,
              current_track_id: args.p_track_id ?? YT_TRACK_UUID,
              playback_status: args.p_status ?? 'playing',
              playback_position: args.p_position ?? 0,
              server_timestamp: new Date().toISOString(),
              host_id: HOST_UUID,
              updated_by: mockState.currentUserId,
              state_version: mockState.playbackVersion,
            },
            error: null,
          };
        }
        if (fn === 'manage_room_queue' || fn === 'advance_room_queue') {
          return {
            data:
              fn === 'advance_room_queue'
                ? {
                    room_id: ROOM_UUID,
                    current_track_id: TRACK2_UUID,
                    playback_status: 'playing',
                    playback_position: 0,
                    server_timestamp: new Date().toISOString(),
                    host_id: HOST_UUID,
                    updated_by: mockState.currentUserId,
                    state_version: ++mockState.playbackVersion,
                  }
                : null,
            error: null,
          };
        }
        return { data: null, error: null };
      }),
      from: (table: string) => {
        if (table === 'rooms') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () =>
                  mockState.allowPrivateAccess
                    ? {
                        data: {
                          id: ROOM_UUID,
                          name: 'Pink Vinyl Hangout',
                          description: 'Collaborative listening together',
                          artwork_url: null,
                          host_id: HOST_UUID,
                          room_type: 'audio',
                          is_public: false,
                          is_active: true,
                          invite_code: 'SYN-PINK01',
                          max_members: 25,
                          theme_id: 'throwback',
                          created_at: new Date().toISOString(),
                        },
                        error: null,
                      }
                    : { data: null, error: null },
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
                      id: 'rm-1',
                      room_id: ROOM_UUID,
                      user_id: HOST_UUID,
                      role: 'host',
                      joined_at: new Date().toISOString(),
                    },
                    {
                      id: 'rm-2',
                      room_id: ROOM_UUID,
                      user_id: MEMBER_UUID,
                      role: 'listener',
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
                    room_id: ROOM_UUID,
                    current_track_id: YT_TRACK_UUID,
                    playback_status: 'paused',
                    playback_position: 12,
                    server_timestamp: new Date().toISOString(),
                    host_id: HOST_UUID,
                    updated_by: HOST_UUID,
                    state_version: mockState.playbackVersion,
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
                  order: async () => ({
                    data: mockState.queueRowsOverride ?? [
                      {
                        id: 'rq-1',
                        room_id: ROOM_UUID,
                        track_id: TRACK2_UUID,
                        added_by: HOST_UUID,
                        position: 0,
                        status: 'queued',
                        tracks: {
                          id: TRACK2_UUID,
                          title: 'Moonlit Cassette',
                          artist_name: 'Kaito & Solis',
                          genre: 'Lo-Fi Beats',
                          duration_seconds: 16,
                          artwork_url: null,
                          audio_url: '/audio/moonlit-cassette.wav',
                          source_info: 'Self-Created Original Synth WAV',
                          provider: 'html5',
                          youtube_video_id: null,
                          embeddable: true,
                        },
                      },
                      {
                        id: 'rq-2',
                        room_id: ROOM_UUID,
                        track_id: YT_TRACK_UUID,
                        added_by: MEMBER_UUID,
                        position: 1,
                        status: 'queued',
                        tracks: {
                          id: YT_TRACK_UUID,
                          title: 'Vaseegara Live',
                          artist_name: 'Bombay Jayashri',
                          genre: 'YouTube · TA',
                          duration_seconds: 210,
                          artwork_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
                          audio_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
                          source_info: 'Official YouTube IFrame Player',
                          provider: 'youtube',
                          youtube_video_id: 'dQw4w9WgXcQ',
                          embeddable: true,
                        },
                      },
                    ],
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        if (table === 'tracks') {
          return {
            select: () => ({
              eq: (_col: string, id: string) => ({
                maybeSingle: async () => ({
                  data:
                    id === YT_TRACK_UUID
                      ? {
                          id: YT_TRACK_UUID,
                          title: 'Vaseegara Live',
                          artist_name: 'Bombay Jayashri',
                          genre: 'YouTube · TA',
                          duration_seconds: 210,
                          artwork_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
                          audio_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
                          source_info: 'Official YouTube IFrame Player',
                          provider: 'youtube',
                          youtube_video_id: 'dQw4w9WgXcQ',
                          embeddable: true,
                        }
                      : {
                          id: TRACK_UUID,
                          title: 'Moonlit Cassette',
                          artist_name: 'Kaito & Solis',
                          genre: 'Lo-Fi Beats',
                          duration_seconds: 16,
                          artwork_url: null,
                          audio_url: '/audio/moonlit-cassette.wav',
                          source_info: 'Sample',
                          provider: 'html5',
                          youtube_video_id: null,
                          embeddable: true,
                        },
                  error: null,
                }),
              }),
              order: () => ({
                limit: async () => ({
                  data: [
                    {
                      id: TRACK_UUID,
                      title: 'Moonlit Cassette',
                      artist_name: 'Kaito & Solis',
                      genre: 'Lo-Fi Beats',
                      duration_seconds: 16,
                      artwork_url: null,
                      audio_url: '/audio/moonlit-cassette.wav',
                      source_info: 'Sample',
                    },
                  ],
                  error: null,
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
                  data: {
                    id: MEMBER_UUID,
                    display_name: 'Aria Chen',
                    username: 'ariachen',
                    avatar_url: 'https://example.com/aria.png',
                    onboarding_completed: true,
                  },
                  error: null,
                }),
              }),
              in: async () => ({
                data: [
                  {
                    id: HOST_UUID,
                    display_name: 'Rhea Kapoor',
                    username: 'rheakapoor',
                    avatar_url: 'https://example.com/rhea.png',
                  },
                  {
                    id: MEMBER_UUID,
                    display_name: 'Aria Chen',
                    username: 'ariachen',
                    avatar_url: 'https://example.com/aria.png',
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === 'messages') {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: async () => ({
                    data: [
                      {
                        id: 'msg-hist-1',
                        room_id: ROOM_UUID,
                        user_id: HOST_UUID,
                        content: 'Welcome to the room! Queue anything you want.',
                        message_type: 'message',
                        created_at: new Date().toISOString(),
                      },
                    ],
                    error: null,
                  }),
                }),
              }),
            }),
            insert: (row: Record<string, unknown>) => {
              mockState.insertedMessages.push(row);
              return {
                select: () => ({
                  single: async () => ({
                    data: {
                      id: `msg-${mockState.insertedMessages.length}`,
                      room_id: row.room_id,
                      user_id: row.user_id,
                      content: row.content,
                      message_type: 'message',
                      created_at: new Date().toISOString(),
                    },
                    error: null,
                  }),
                }),
              };
            },
          };
        }
        if (table === 'dedications') {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: async () => ({
                    data: mockState.insertedDedications,
                    error: null,
                  }),
                }),
              }),
            }),
            insert: async (row: Record<string, unknown>) => {
              mockState.insertedDedications.unshift({
                id: `ded-${mockState.insertedDedications.length + 1}`,
                room_id: row.room_id,
                from_user_id: row.from_user_id,
                to_user_id: row.to_user_id,
                track_id: row.track_id,
                note: row.note,
                created_at: new Date().toISOString(),
                tracks: { title: 'Moonlit Cassette', artist_name: 'Kaito & Solis' },
              });
              return { error: null };
            },
          };
        }
        if (table === 'reactions') {
          return {
            insert: async () => ({ error: null }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              order: () => ({ limit: async () => ({ data: [], error: null }) }),
              maybeSingle: async () => ({ data: null, error: null }),
            }),
            limit: async () => ({ data: [], error: null }),
          }),
        };
      },
    }),
  };
});

class MockAudioElement {
  src = '';
  crossOrigin: string | null = null;
  preload = 'metadata';
  volume = 1;
  muted = false;
  paused = true;
  currentTime = 0;
  duration = 16;
  readyState = 4;
  error: MediaError | null = null;
  addEventListener = vi.fn();
  removeEventListener = vi.fn();
  load = vi.fn();
  play = vi.fn(async () => {
    this.paused = false;
  });
  pause = vi.fn(() => {
    this.paused = true;
  });
  removeAttribute = vi.fn();
}

function renderRoom(initialPath: string) {
  return render(
    <ThemeProvider>
      <MotionRoot>
        <ToastProvider>
          <AuthProvider>
            <PlayerProvider>
              <LibraryProvider>
                <MemoryRouter initialEntries={[initialPath]}>
                  <Routes>
                    <Route
                      path="/rooms/:roomId"
                      element={
                        <ProtectedRoute>
                          <ListeningRoomPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route path="/login" element={<h1>Login Redirect Target</h1>} />
                    <Route path="/rooms" element={<h1>Rooms Hub</h1>} />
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

describe('Prompt 7: Collaborative Listening Rooms, YouTube Sync & Social Interaction', () => {
  beforeEach(() => {
    mockState.authenticated = true;
    mockState.allowPrivateAccess = true;
    mockState.playbackVersion = 1;
    mockState.broadcastHandlers.clear();
    mockState.rpcCalls.length = 0;
    mockState.insertedMessages.length = 0;
    mockState.insertedDedications.length = 0;
    mockState.queueRowsOverride = null;
    vi.clearAllMocks();
    vi.stubGlobal(
      'Audio',
      vi.fn(function () {
        return new MockAudioElement();
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('parses room IDs, invite codes, and full invite links accurately', async () => {
    expect(
      parseRoomJoinInput('https://cadence-chi-cyan.vercel.app/rooms/join?code=syn-a4k9p2')
    ).toEqual({ kind: 'code', value: 'SYN-A4K9P2' });

    expect(parseRoomJoinInput(ROOM_UUID)).toEqual({ kind: 'room_id', value: ROOM_UUID });

    const joinedFromUrl = await joinRoomByIdOrLink(
      'https://cadence-chi-cyan.vercel.app/rooms/join?code=SYN-LIVE01'
    );
    expect(joinedFromUrl).toBe(ROOM_UUID);
    expect(
      mockState.rpcCalls.some(
        (c) => c.fn === 'join_room_by_identifier' && c.args.p_identifier === 'SYN-LIVE01'
      )
    ).toBe(true);

    const created = await createListeningRoom({
      name: 'Sunset Groove',
      description: 'Friends night',
      isPublic: false,
      maxMembers: 15,
      themeId: 'throwback',
    });
    expect(created.themeId).toBe('throwback');
    expect(
      mockState.rpcCalls.some(
        (c) => c.fn === 'create_listening_room' && c.args.p_theme_id === 'throwback'
      )
    ).toBe(true);
  });

  it('allows any room member to control shared YouTube playback, Play Next queue, chat, reactions & dedications', async () => {
    renderRoom(`/rooms/${ROOM_UUID}`);

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Pink Vinyl Hangout')
    );

    // Wait for Realtime sync subscription + hydration
    expect(await screen.findByText('Synced')).toBeInTheDocument();

    // Collaborative controls enabled for member
    expect(screen.getByText('Collaborative Playback Controls Active')).toBeInTheDocument();
    const playBtn = screen.getByRole('button', { name: 'Room play' });
    expect(playBtn).toBeEnabled();

    // Queue shows who added each song + Play Next button on queued items after index 0
    expect(await screen.findByText(/Added by Rhea Kapoor/i)).toBeInTheDocument();
    expect(await screen.findByText(/Added by Aria Chen/i)).toBeInTheDocument();

    // Participant presence & chat both render real profile avatars & Listening now
    const rheaAvatars = screen.getAllByAltText('Rhea Kapoor');
    expect(rheaAvatars.length).toBeGreaterThanOrEqual(2);
    expect(rheaAvatars[0]).toHaveAttribute('src', 'https://example.com/rhea.png');
    expect(screen.getAllByText('Listening now').length).toBeGreaterThan(0);

    // Play triggers deterministic server-ordered update_room_playback_state + YouTube IFrame load
    fireEvent.click(playBtn);
    await waitFor(() =>
      expect(
        mockState.rpcCalls.some(
          (c) =>
            c.fn === 'update_room_playback_state' &&
            c.args.p_status === 'playing' &&
            c.args.p_expected_version === null
        )
      ).toBe(true)
    );
    await waitFor(() =>
      expect(
        mockState.ytPlayerCalls.playVideo.mock.calls.length +
          mockState.ytPlayerCalls.loadVideoById.mock.calls.length
      ).toBeGreaterThan(0)
    );

    // Incoming realtime broadcast from another user seeks / updates state
    const syncHandler = mockState.broadcastHandlers.get(`room-sync:${ROOM_UUID}:playback_sync`);
    expect(syncHandler).toBeDefined();
    syncHandler?.({
      payload: {
        roomId: ROOM_UUID,
        currentTrackId: YT_TRACK_UUID,
        status: 'playing',
        positionSeconds: 88,
        serverTimestamp: new Date().toISOString(),
        hostId: HOST_UUID,
        updatedBy: HOST_UUID,
        version: 99,
        action: 'seek',
      },
    });
    await waitFor(() =>
      expect(
        mockState.ytPlayerCalls.seekTo.mock.calls.some(
          ([pos, allow]: [number, boolean]) => allow === true && Math.abs(pos - 88) < 2
        )
      ).toBe(true)
    );

    // Play Next promotes queued track
    fireEvent.click(screen.getByRole('button', { name: 'Play Vaseegara Live next' }));
    await waitFor(() =>
      expect(
        mockState.rpcCalls.some(
          (c) => c.fn === 'manage_room_queue' && c.args.p_action === 'play_next'
        )
      ).toBe(true)
    );

    // Chat history loaded + new persisted message sent
    expect(
      await screen.findByText('Welcome to the room! Queue anything you want.')
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Room chat message'), {
      target: { value: 'Love this track!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    await waitFor(() =>
      expect(mockState.insertedMessages.some((m) => m.content === 'Love this track!')).toBe(true)
    );
    expect(await screen.findByText('Love this track!')).toBeInTheDocument();

    // Live Sparkle reaction broadcasts immediately
    fireEvent.click(screen.getByRole('button', { name: 'React Sparkle' }));
    expect(await screen.findByLabelText('Live room reactions')).toBeInTheDocument();

    // Dedication composer submits & renders in activity tab
    fireEvent.click(screen.getByRole('button', { name: /Dedicate/i }));
    fireEvent.change(screen.getByLabelText('Note (optional)'), {
      target: { value: 'For our weekend vibes' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send Dedication' }));
    await waitFor(() => expect(mockState.insertedDedications.length).toBe(1));
  });

  it('renders safely when the room queue payload contains malformed rows', async () => {
    mockState.queueRowsOverride = [
      null,
      { id: 'bad-missing-track', room_id: ROOM_UUID, position: 0, status: 'queued' },
      {
        id: 'rq-valid',
        room_id: ROOM_UUID,
        track_id: TRACK2_UUID,
        added_by: HOST_UUID,
        position: 1,
        status: 'queued',
        tracks: {
          id: TRACK2_UUID,
          title: 'Moonlit Cassette',
          artist_name: 'Kaito & Solis',
          genre: 'Lo-Fi Beats',
          duration_seconds: 16,
          artwork_url: null,
          audio_url: '/audio/moonlit-cassette.wav',
          source_info: 'Self-Created Original Synth WAV',
          provider: 'html5',
          youtube_video_id: null,
          embeddable: true,
        },
      },
    ];

    renderRoom(`/rooms/${ROOM_UUID}`);

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Pink Vinyl Hangout');
    expect(await screen.findByText(/Moonlit Cassette/i)).toBeInTheDocument();
    expect(screen.getByText('Shared Queue (1)')).toBeInTheDocument();
  });

  it('blocks unauthenticated users via ProtectedRoute and rejects unauthorized private room access', async () => {
    mockState.authenticated = false;
    renderRoom(`/rooms/${ROOM_UUID}`);

    expect(await screen.findByRole('heading', { name: 'Login Redirect Target' })).toBeInTheDocument();

    mockState.authenticated = true;
    mockState.allowPrivateAccess = false;
    renderRoom(`/rooms/${ROOM_UUID}`);

    expect(await screen.findByText('Cannot access listening room')).toBeInTheDocument();
  });
});
