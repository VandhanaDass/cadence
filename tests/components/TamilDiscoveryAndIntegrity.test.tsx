import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/feedback/ToastProvider';
import { TamilMusicDiscoverySection } from '@/components/media/TamilMusicDiscoverySection';
import { MotionRoot } from '@/components/motion/MotionPrimitives';
import { LibraryProvider } from '@/context/LibraryContext';
import { PlayerProvider, usePlayer } from '@/context/PlayerContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { LandingPage } from '@/pages/LandingPage';
import { RoomsHubPage } from '@/pages/social/RoomsHubPage';
import { fetchHomeDashboardData } from '@/services/dashboardService';
import { fetchActivePublicRooms } from '@/services/roomsService';
import { clearYouTubeSearchCache } from '@/services/youtubeSearchService';

const ROOM_PROD_ID = '55555555-5555-4555-8555-555555555555';

vi.mock('@/lib/env', async () => {
  const actual = await vi.importActual<typeof import('@/lib/env')>('@/lib/env');
  return {
    ...actual,
    isSupabaseConfigured: true,
    allowDemoMode: false,
    isProductionMissingSupabase: false,
    hasYouTubeSearchProxy: true,
    youtubeSearchEndpoint: 'https://test-project.supabase.co/functions/v1/youtube-search',
  };
});

vi.mock('@/context/AuthContext', () => {
  const authValue = {
    authStatus: 'signed_out' as const,
    isDemoMode: false,
    configError: null,
    user: null,
    session: null,
    profile: {
      id: 'guest',
      displayName: 'Listener',
      username: 'guest',
      bio: '',
      favoriteGenres: [],
      avatarUrl: '',
      onboardingCompleted: true,
    },
    settings: {
      themePreference: 'light' as const,
      themeAccent: 'violet-sky' as const,
      privacyProfileVisibility: 'public' as const,
      showListeningActivity: true,
      allowFriendRequests: true,
      allowRoomInvites: true,
    },
    pendingVerificationEmail: null,
    signUp: vi.fn(),
    resendVerificationEmail: vi.fn(),
    signIn: vi.fn(),
    signOut: vi.fn(),
    requestPasswordReset: vi.fn(),
    completePasswordReset: vi.fn(),
    updateProfile: vi.fn(),
    updateSettings: vi.fn(),
    completeOnboarding: vi.fn(),
  };

  return {
    useAuth: () => authValue,
    useOptionalAuth: () => authValue,
  };
});

vi.mock('@/lib/youtubeIframeApi', async () => {
  const actual = await vi.importActual<typeof import('@/lib/youtubeIframeApi')>(
    '@/lib/youtubeIframeApi'
  );
  return {
    ...actual,
    loadYouTubeIframeApi: vi.fn(async () => ({
      Player: vi.fn(function (_el: HTMLElement, opts: { events?: { onReady?: (e: { target: unknown }) => void } }) {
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
          getCurrentTime: () => 0,
          getDuration: () => 245,
          getPlayerState: () => 1,
        };
        queueMicrotask(() => opts.events?.onReady?.({ target: instance }));
        return instance;
      }),
      PlayerState: actual.YT_PLAYER_STATE,
    })),
  };
});

vi.mock('@/lib/supabase', () => ({
  getSupabaseClient: () => ({
    auth: {
      getUser: vi.fn(async () => ({ data: { user: null }, error: null })),
    },
    from: (table: string) => {
      if (table === 'rooms') {
        const rows = [
          {
            id: ROOM_PROD_ID,
            name: 'Chennai Evening Tamil Room',
            description: 'Real Tamil songs shared queue',
            artwork_url: null,
            host_id: 'host-1',
            room_type: 'audio',
            is_public: true,
            is_active: true,
            invite_code: 'RM-9182',
            max_members: 25,
            theme_id: 'chill',
            created_at: '2026-12-16T10:00:00Z',
          },
        ];
        const chain: Record<string, unknown> = {
          eq: () => chain,
          order: () => ({
            limit: async () => ({ data: rows, error: null }),
          }),
        };
        return { select: () => chain };
      }
      if (table === 'room_state') {
        return {
          select: () => ({
            in: async () => ({
              data: [
                {
                  room_id: ROOM_PROD_ID,
                  playback_status: 'paused',
                  current_track_id: null,
                  tracks: null,
                },
              ],
              error: null,
            }),
          }),
        };
      }
      if (table === 'tracks') {
        const orderChain = {
          order: () => ({ limit: async () => ({ data: [], error: null }) }),
        };
        return {
          select: () => ({ ...orderChain, eq: () => orderChain }),
        };
      }
      if (table === 'playlists') {
        const orderChain = {
          order: () => ({ limit: async () => ({ data: [], error: null }) }),
        };
        return {
          select: () => ({ eq: () => orderChain }),
        };
      }
      return {
        select: () => ({
          in: async () => ({ data: [], error: null }),
          limit: async () => ({ data: [], error: null }),
        }),
      };
    },
  }),
}));

function ActiveTrackBadge() {
  const { currentTrack } = usePlayer();
  return <div data-testid="active-yt-title">{currentTrack?.title ?? 'none'}</div>;
}

describe('Objective 1-4 — Real Tamil Discovery & Production Data Integrity', () => {
  beforeEach(() => {
    clearYouTubeSearchCache();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('discovers real Tamil songs across categories, Tamil script, transliteration, pagination, playback, and quota errors', async () => {
    const fetchMock = vi.fn(async (_url: unknown, init?: { body?: string }) => {
      const req = JSON.parse(init?.body ?? '{}') as {
        q?: string;
        pageToken?: string | null;
        relevanceLanguage?: string | null;
      };

      if (req.q === 'quota-trigger') {
        return new Response(
          JSON.stringify({
            error: 'quota_exceeded',
            message: 'YouTube Data API daily quota reached.',
          }),
          { status: 429, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (req.pageToken === 'PAGE_2') {
        return new Response(
          JSON.stringify({
            items: [
              {
                videoId: 'ytTamPage2ID',
                snippet: {
                  title: 'Munbe Vaa - Official Music Video',
                  channelTitle: 'Saregama Tamil',
                  defaultAudioLanguage: 'ta',
                  thumbnails: { high: { url: 'https://i.ytimg.com/vi/ytTamPage2ID/hqdefault.jpg' } },
                },
                contentDetails: { duration: 'PT5M58S' },
                status: { embeddable: true },
              },
            ],
            nextPageToken: null,
            totalResults: 2,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      const title =
        req.q === 'தமிழ் மெலடி'
          ? 'தமிழ் மெலடி தொகுப்பு - AR Rahman'
          : req.q === 'Vaseegara'
            ? 'Vaseegara Official Tamil Song'
            : `${req.q} Official Tamil Audio`;

      return new Response(
        JSON.stringify({
          items: [
            {
              videoId: `vid_${Buffer.from(req.q ?? 'q').toString('hex').slice(0, 8)}`,
              snippet: {
                title,
                channelTitle: 'Sony Music South',
                defaultAudioLanguage: 'ta',
                thumbnails: { high: { url: 'https://i.ytimg.com/vi/ytTamMain123/hqdefault.jpg' } },
              },
              contentDetails: { duration: 'PT4M12S' },
              status: { embeddable: true },
            },
          ],
          nextPageToken: 'PAGE_2',
          totalResults: 50,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    vi.stubGlobal('fetch', fetchMock);

    render(
      <ThemeProvider>
        <MotionRoot>
          <ToastProvider>
            <LibraryProvider>
              <PlayerProvider>
                <MemoryRouter>
                  <ActiveTrackBadge />
                  <TamilMusicDiscoverySection />
                </MemoryRouter>
              </PlayerProvider>
            </LibraryProvider>
          </ToastProvider>
        </MotionRoot>
      </ThemeProvider>
    );

    // All 6 Tamil categories visible
    for (const label of [
      'Tamil Hits',
      'Melody',
      'Romantic',
      'Classic',
      'Indie Tamil',
      'Latest Tamil Music',
    ]) {
      expect(screen.getByRole('button', { name: new RegExp(label) })).toBeInTheDocument();
    }

    // Initial real Tamil YouTube results load with relevanceLanguage='ta'
    await waitFor(() =>
      expect(screen.getByText('Tamil hit songs Official Tamil Audio')).toBeInTheDocument()
    );
    expect(screen.getByText('Sony Music South')).toBeInTheDocument();
    const firstCallBody = JSON.parse((fetchMock.mock.calls[0]?.[1] as { body: string }).body);
    expect(firstCallBody.relevanceLanguage).toBe('ta');

    // Switch category -> fetches Melody
    fireEvent.click(screen.getByRole('button', { name: /Melody/i }));
    await waitFor(() =>
      expect(screen.getByText('Tamil melody songs Official Tamil Audio')).toBeInTheDocument()
    );

    // Search using Tamil script
    fireEvent.change(screen.getByLabelText('Search Tamil music'), {
      target: { value: 'தமிழ் மெலடி' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search Tamil Songs' }));
    await waitFor(() =>
      expect(screen.getByText('தமிழ் மெலடி தொகுப்பு - AR Rahman')).toBeInTheDocument()
    );

    // Search using English transliteration prompt
    fireEvent.click(screen.getByRole('button', { name: 'Vaseegara' }));
    await waitFor(() =>
      expect(screen.getByText('Vaseegara Official Tamil Song')).toBeInTheDocument()
    );

    // Pagination appends nextPageToken results cleanly
    fireEvent.click(screen.getByRole('button', { name: 'Load More Tamil Songs' }));
    await waitFor(() =>
      expect(screen.getByText('Munbe Vaa - Official Music Video')).toBeInTheDocument()
    );

    // Clicking Play dispatches YouTube track into PlayerContext
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Play Munbe Vaa - Official Music Video' }));
    });
    expect(screen.getByTestId('active-yt-title')).toHaveTextContent(
      'Munbe Vaa - Official Music Video'
    );

    // Quota error handles gracefully
    fireEvent.change(screen.getByLabelText('Search Tamil music'), {
      target: { value: 'quota-trigger' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search Tamil Songs' }));
    await waitFor(() => expect(screen.getByText('YouTube API Quota Reached')).toBeInTheDocument());
  });

  it('removes fictional sample music/rooms from LandingPage & Listening Rooms production views', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            items: [
              {
                videoId: 'ytLandingTam1',
                snippet: {
                  title: 'Nenjukkul Peidhidum Live Tamil Preview',
                  channelTitle: 'Harris Jayaraj Official',
                  defaultAudioLanguage: 'ta',
                },
                contentDetails: { duration: 'PT5M10S' },
                status: { embeddable: true },
              },
            ],
            nextPageToken: null,
            totalResults: 1,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    // 1. LandingPage shows real Tamil preview and ZERO fictional sample songs/rooms
    const landing = render(
      <ThemeProvider>
        <MotionRoot>
          <ToastProvider>
            <LibraryProvider>
              <PlayerProvider>
                <MemoryRouter>
                  <LandingPage />
                </MemoryRouter>
              </PlayerProvider>
            </LibraryProvider>
          </ToastProvider>
        </MotionRoot>
      </ThemeProvider>
    );

    await waitFor(() =>
      expect(screen.getByText('Nenjukkul Peidhidum Live Tamil Preview')).toBeInTheDocument()
    );

    const landingText = document.body.textContent ?? '';
    for (const forbidden of [
      'Moonlit Cassette',
      'Kaito & Solis',
      'Orbital Drift',
      'Vesper Wave',
      'Midnight Analog Study',
      'Neon Highway FM',
      'Deep Focus Architecture',
      'SYN-4821',
    ]) {
      expect(landingText).not.toContain(forbidden);
    }
    landing.unmount();

    // 2. Backend services never fabricate live playback or listener count on idle Supabase rooms
    const roomsRes = await fetchActivePublicRooms();
    expect(roomsRes.source).toBe('supabase');
    expect(roomsRes.rooms[0]).toMatchObject({
      name: 'Chennai Evening Tamil Room',
      playbackStatus: 'paused',
      currentTrackTitle: 'No track currently playing',
      participantCount: null,
    });

    const dashRes = await fetchHomeDashboardData();
    expect(dashRes.activeRooms.items[0]).toMatchObject({
      name: 'Chennai Evening Tamil Room',
      status: 'paused',
      currentTrack: 'No track currently playing',
      participantCount: null,
    });

    // 3. RoomsHubPage shows truthful Supabase room status, Tamil discovery filter, and zero fictional entries
    render(
      <ThemeProvider>
        <MotionRoot>
          <ToastProvider>
            <LibraryProvider>
              <PlayerProvider>
                <MemoryRouter>
                  <RoomsHubPage />
                </MemoryRouter>
              </PlayerProvider>
            </LibraryProvider>
          </ToastProvider>
        </MotionRoot>
      </ThemeProvider>
    );

    await waitFor(() =>
      expect(screen.getByText('Chennai Evening Tamil Room')).toBeInTheDocument()
    );
    expect(screen.getByText('No track currently playing')).toBeInTheDocument();
    expect(screen.getByText('Up to 25 members')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tamil Rooms' })).toBeInTheDocument();

    const hubText = document.body.textContent ?? '';
    for (const forbidden of [
      'Moonlit Cassette',
      'Kaito & Solis',
      'Orbital Drift',
      'Vesper Wave',
      'Midnight Analog Study',
      'Neon Highway FM',
      'Deep Focus Architecture',
      'SYN-4821',
    ]) {
      expect(hubText).not.toContain(forbidden);
    }
  });
});
