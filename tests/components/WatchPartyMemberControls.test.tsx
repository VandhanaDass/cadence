import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@/context/ThemeContext';
import { MotionRoot } from '@/components/motion/MotionPrimitives';
import { ToastProvider } from '@/components/feedback/ToastProvider';
import { AuthProvider } from '@/context/AuthContext';
import { PlayerProvider } from '@/context/PlayerContext';
import { LibraryProvider } from '@/context/LibraryContext';
import { WatchPartyPage } from '@/pages/social/WatchPartyPage';
import {
  endWatchPartyRpc,
  fetchPublicWatchParties,
  fetchWatchPartyDetail,
  joinWatchPartyByCodeRpc,
  leaveWatchPartyRpc,
  updateWatchPartyPlaybackRpc,
} from '@/services/watchPartyService';
import type { PlaybackStatus, RoomMemberDetail, WatchParty, WatchPartyDetailData } from '@/types';

// Force backend (Express + Socket.IO) mode for the whole rendered tree.
vi.mock('@/lib/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/env')>();
  return { ...actual, isBackendConfigured: true };
});

// No live sockets in tests.
vi.mock('@/lib/socketClient', () => ({
  getSocketClient: () => null,
  disconnectSocketClient: vi.fn(),
}));

// Control watch-party data calls; keep the pure helpers (merge/resolve) real.
vi.mock('@/services/watchPartyService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/watchPartyService')>();
  return {
    ...actual,
    fetchPublicWatchParties: vi.fn(),
    fetchWatchPartyDetail: vi.fn(),
    joinWatchPartyByCodeRpc: vi.fn(),
    leaveWatchPartyRpc: vi.fn(),
    updateWatchPartyPlaybackRpc: vi.fn(),
    endWatchPartyRpc: vi.fn(),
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
  private listeners = new Map<string, Set<() => void>>();

  addEventListener(type: string, cb: () => void) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(cb);
  }
  removeEventListener(type: string, cb: () => void) {
    this.listeners.get(type)?.delete(cb);
  }
  emit(type: string) {
    for (const cb of this.listeners.get(type) ?? []) cb();
  }
  load() {
    this.emit('loadedmetadata');
  }
  play() {
    this.paused = false;
    this.emit('playing');
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
    this.emit('pause');
  }
  removeAttribute(attr: string) {
    if (attr === 'src') this.src = '';
  }
}

function makeDetail(overrides: Partial<WatchPartyDetailData> = {}): WatchPartyDetailData {
  const party: WatchParty = {
    id: 'party-1',
    roomId: 'party-1',
    title: 'Phase 1 Party',
    hostId: 'host-1',
    hostName: 'Party Host',
    inviteCode: 'WP-TEST01',
    youtubeVideoId: 'jfKfPfyJRdk',
    isPublic: true,
    isActive: true,
    playbackStatus: 'paused',
    playbackPosition: 0,
    serverTimestamp: '2026-01-01T00:00:00.000Z',
    updatedBy: 'host-1',
    version: 3,
    viewerCount: 2,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
  const members: RoomMemberDetail[] = [
    {
      id: 'party-1:host-1',
      roomId: 'party-1',
      userId: 'host-1',
      displayName: 'Party Host',
      username: 'host',
      avatarUrl: null,
      role: 'host',
      joinedAt: '2026-01-01T00:00:00.000Z',
      isOnline: true,
    },
    {
      id: 'party-1:member-1',
      roomId: 'party-1',
      userId: 'member-1',
      displayName: 'Member One',
      username: 'member',
      avatarUrl: null,
      role: 'listener',
      joinedAt: '2026-01-01T00:00:01.000Z',
      isOnline: true,
    },
  ];
  return {
    party,
    members,
    currentUserId: 'member-1',
    currentUserRole: 'listener',
    isMember: true,
    source: 'supabase',
    ...overrides,
  };
}

function renderWatchRoom(initialPath = '/watch/party-1') {
  return render(
    <ThemeProvider>
      <MotionRoot>
        <ToastProvider>
          <AuthProvider>
            <PlayerProvider>
              <LibraryProvider>
                <MemoryRouter initialEntries={[initialPath]}>
                  <Routes>
                    <Route path="/watch/:partyId" element={<WatchPartyPage />} />
                    <Route path="/watch" element={<h1>Watch Hub</h1>} />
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

describe('Watch Party member playback controls (Phase 1, backend mode)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.stubGlobal(
      'Audio',
      vi.fn(function () {
        return new MockAudioElement();
      })
    );
    vi.stubGlobal('YT', {
      Player: vi.fn(function () {
        return {
          destroy: vi.fn(),
          loadVideoById: vi.fn(),
          cueVideoById: vi.fn(),
          playVideo: vi.fn(),
          pauseVideo: vi.fn(),
          seekTo: vi.fn(),
          getCurrentTime: () => 0,
          getDuration: () => 120,
          getPlayerState: () => 2,
          getVideoData: () => ({ title: 'Demo Video', video_id: 'jfKfPfyJRdk' }),
        };
      }),
      PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 },
    });
    vi.mocked(fetchWatchPartyDetail).mockReset();
    vi.mocked(updateWatchPartyPlaybackRpc).mockReset();
    vi.mocked(endWatchPartyRpc).mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('enables play, seek and video changes for an active member and reflects authoritative state', async () => {
    vi.mocked(fetchWatchPartyDetail).mockResolvedValue(makeDetail());
    vi.mocked(updateWatchPartyPlaybackRpc).mockImplementation(
      async (
        _partyId: string,
        videoId: string,
        status: PlaybackStatus,
        positionSeconds: number,
        expectedVersion?: number
      ) => ({
        partyId: 'party-1',
        roomId: 'party-1',
        youtubeVideoId: videoId,
        playbackStatus: status,
        playbackPosition: positionSeconds,
        serverTimestamp: '2026-01-01T00:00:05.000Z',
        updatedBy: 'member-1',
        version: (expectedVersion ?? 3) + 1,
      })
    );

    renderWatchRoom();

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Phase 1 Party')
    );

    // Member controls are enabled (no host-only lockout).
    const playButton = screen.getByRole('button', { name: 'Video play' });
    expect(playButton).toBeEnabled();
    expect(screen.getByLabelText('Watch party video progress')).toBeEnabled();
    expect(screen.getByLabelText('YouTube video URL')).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Load Video' })).toBeEnabled();
    expect(screen.getByText(/Party Video Controls/)).toBeInTheDocument();

    // Member presses play -> backend playback RPC with the current state version.
    fireEvent.click(playButton);
    await waitFor(() =>
      expect(updateWatchPartyPlaybackRpc).toHaveBeenCalledWith(
        'party-1',
        'jfKfPfyJRdk',
        'playing',
        expect.any(Number),
        3
      )
    );

    // UI converges on the authoritative server state (version 4, playing).
    expect(await screen.findByRole('button', { name: 'Video pause' })).toBeEnabled();
    await screen.findByText(/State v4/);

    // Member changes the video.
    const urlInput = screen.getByLabelText('YouTube video URL');
    fireEvent.change(urlInput, {
      target: { value: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Load Video' }));

    await waitFor(() =>
      expect(updateWatchPartyPlaybackRpc).toHaveBeenCalledWith(
        'party-1',
        'dQw4w9WgXcQ',
        'playing',
        0,
        4
      )
    );
    // Exact match: the ID span, not the "YouTube Video (<id>)" title fallback.
    expect(await screen.findByText('dQw4w9WgXcQ', { exact: true })).toBeInTheDocument();

    // Ending the party stays host-only: no End Party button for members.
    expect(screen.queryByRole('button', { name: /End Party/i })).not.toBeInTheDocument();
  });

  it('denies playback control and video changes to non-member viewers', async () => {
    vi.mocked(fetchWatchPartyDetail).mockResolvedValue(
      makeDetail({ currentUserId: 'outsider-1', currentUserRole: null, isMember: false })
    );

    renderWatchRoom();

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Phase 1 Party')
    );

    expect(screen.getByRole('button', { name: 'Video play' })).toBeDisabled();
    expect(screen.getByLabelText('Watch party video progress')).toBeDisabled();
    expect(screen.getByLabelText('YouTube video URL')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Load Video' })).toBeDisabled();
    expect(
      screen.getByText('Only Watch Party members can control playback.')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /End Party/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Video play' }));
    expect(updateWatchPartyPlaybackRpc).not.toHaveBeenCalled();
  });

  it('keeps End Party host-only and lets the host control playback', async () => {
    vi.mocked(fetchWatchPartyDetail).mockResolvedValue(
      makeDetail({ currentUserId: 'host-1', currentUserRole: 'host' })
    );
    vi.mocked(endWatchPartyRpc).mockResolvedValue(undefined);

    renderWatchRoom();

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Phase 1 Party')
    );

    expect(screen.getByRole('button', { name: 'Video play' })).toBeEnabled();

    const endButton = screen.getByRole('button', { name: /End Party/i });
    fireEvent.click(endButton);

    await waitFor(() => expect(endWatchPartyRpc).toHaveBeenCalledWith('party-1'));
    expect(await screen.findByRole('heading', { name: 'Watch Hub' })).toBeInTheDocument();
  });

  it('lets an active member leave the Watch Party and lets non-members join a public party', async () => {
    vi.mocked(fetchWatchPartyDetail).mockResolvedValueOnce(
      makeDetail({ currentUserId: 'outsider-1', currentUserRole: null, isMember: false })
    );
    vi.mocked(joinWatchPartyByCodeRpc).mockResolvedValueOnce('party-1');
    vi.mocked(fetchWatchPartyDetail).mockResolvedValueOnce(
      makeDetail({ currentUserId: 'outsider-1', currentUserRole: 'listener', isMember: true })
    );
    vi.mocked(leaveWatchPartyRpc).mockResolvedValueOnce(undefined);

    renderWatchRoom();

    const joinBtn = await screen.findByRole('button', { name: /Join Party/i });
    fireEvent.click(joinBtn);
    await waitFor(() => expect(joinWatchPartyByCodeRpc).toHaveBeenCalledWith('WP-TEST01'));

    const leaveBtn = await screen.findByRole('button', { name: /Leave Party/i });
    fireEvent.click(leaveBtn);
    await waitFor(() => expect(leaveWatchPartyRpc).toHaveBeenCalledWith('party-1', 'party-1'));
    expect(await screen.findByRole('heading', { name: 'Watch Hub' })).toBeInTheDocument();
  });

  it('pre-fills invitation code from ?code= query param in WatchPartyHub', async () => {
    vi.mocked(fetchPublicWatchParties).mockResolvedValueOnce({ parties: [], source: 'supabase' });

    render(
      <ThemeProvider>
        <MotionRoot>
          <ToastProvider>
            <AuthProvider>
              <LibraryProvider>
                <PlayerProvider>
                  <MemoryRouter initialEntries={['/watch?code=wp-test01']}>
                    <Routes>
                      <Route path="/watch" element={<WatchPartyPage />} />
                    </Routes>
                  </MemoryRouter>
                </PlayerProvider>
              </LibraryProvider>
            </AuthProvider>
          </ToastProvider>
        </MotionRoot>
      </ThemeProvider>
    );

    expect(await screen.findByLabelText('Invitation Code')).toHaveValue('WP-TEST01');
  });

  it('redirects signed-out users to /login?redirect=... when joining via ?code= in WatchPartyHub', async () => {
    vi.mocked(fetchPublicWatchParties).mockResolvedValueOnce({ parties: [], source: 'supabase' });

    function LoginProbe() {
      const loc = useLocation();
      return <h1>{`LoginTarget:${loc.pathname}${loc.search}`}</h1>;
    }

    render(
      <ThemeProvider>
        <MotionRoot>
          <ToastProvider>
            <AuthProvider>
              <LibraryProvider>
                <PlayerProvider>
                  <MemoryRouter initialEntries={['/watch?code=WP-TEST01']}>
                    <Routes>
                      <Route path="/watch" element={<WatchPartyPage />} />
                      <Route path="/login" element={<LoginProbe />} />
                    </Routes>
                  </MemoryRouter>
                </PlayerProvider>
              </LibraryProvider>
            </AuthProvider>
          </ToastProvider>
        </MotionRoot>
      </ThemeProvider>
    );

    expect(await screen.findByLabelText('Invitation Code')).toHaveValue('WP-TEST01');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 25));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Join Watch Party' }));

    expect(
      await screen.findByRole('heading', {
        name: 'LoginTarget:/login?redirect=%2Fwatch%3Fcode%3DWP-TEST01',
      })
    ).toBeInTheDocument();
  });
});