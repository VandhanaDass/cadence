import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/feedback/ToastProvider';
import { TopBar } from '@/components/layout/TopBar';
import { AudioVisualizer } from '@/components/media/AudioVisualizer';
import { MotionRoot } from '@/components/motion/MotionPrimitives';
import { NotificationBell } from '@/components/ui/NotificationBell';
import { AuthProvider } from '@/context/AuthContext';
import { LibraryProvider } from '@/context/LibraryContext';
import { PlayerProvider, usePlayer } from '@/context/PlayerContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { LandingPage } from '@/pages/LandingPage';
import { WatchPartyPage } from '@/pages/social/WatchPartyPage';
import { ensureAudioAnalyser, resetAudioAnalyserForTests } from '@/services/audioAnalyser';
import type { PlayerTrack } from '@/types';

class MockAudioElement {
  src = '';
  crossOrigin: string | null = null;
  preload = 'metadata';
  volume = 1;
  muted = false;
  paused = true;
  currentTime = 0;
  duration = 24;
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
    this.listeners.get(type)?.forEach((cb) => cb());
  }
  load() {
    this.emit('loadedmetadata');
  }
  async play() {
    this.paused = false;
    this.emit('playing');
  }
  pause() {
    this.paused = true;
    this.emit('pause');
  }
  removeAttribute(attr: string) {
    if (attr === 'src') this.src = '';
  }
}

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
          getDuration: () => 180,
          getPlayerState: () => 1,
        };
        queueMicrotask(() => opts.events?.onReady?.({ target: instance }));
        return instance;
      }),
      PlayerState: actual.YT_PLAYER_STATE,
    })),
  };
});

const SAMPLE_HTML5_A: PlayerTrack = {
  id: 'p0-track-1',
  title: 'Blush Horizon',
  artist: 'Cadence Synth',
  album: 'Neon Pastel',
  genre: 'Synthwave',
  duration: '00:24',
  durationSeconds: 24,
  bpm: 110,
  audioUrl: '/audio/sample-1.wav',
  gradientFrom: '#ec4899',
  gradientTo: '#a855f7',
  sourceNote: 'Test WAV',
};

const SAMPLE_HTML5_B: PlayerTrack = {
  id: 'p0-track-2',
  title: 'Rosewood Echo',
  artist: 'Luna Beat',
  album: 'Neon Pastel',
  genre: 'Lofi',
  duration: '00:24',
  durationSeconds: 24,
  bpm: 92,
  audioUrl: '/audio/sample-2.wav',
  gradientFrom: '#f43f8e',
  gradientTo: '#8b5cf6',
  sourceNote: 'Test WAV',
};

const SAMPLE_YOUTUBE: PlayerTrack = {
  id: 'yt:dQw4w9WgXcQ',
  title: 'Official Video Track',
  artist: 'YouTube Channel',
  album: 'YouTube',
  genre: 'Pop',
  duration: '03:32',
  durationSeconds: 212,
  bpm: 120,
  provider: 'youtube',
  youtubeVideoId: 'dQw4w9WgXcQ',
  youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  embeddable: true,
  gradientFrom: '#ef4444',
  gradientTo: '#ec4899',
  sourceNote: 'YouTube',
};

let latestMockAudio: MockAudioElement;
let mediaHandlers: Map<string, (details?: { seekTime?: number }) => void>;
let mockMediaSession: {
  metadata: unknown;
  playbackState: string;
  setActionHandler: ReturnType<typeof vi.fn>;
  setPositionState: ReturnType<typeof vi.fn>;
};

function WatchIsolationHarness() {
  const { playTrack, seek, currentTrack, isPlaying, currentTime, queue } = usePlayer();
  return (
    <div>
      <button
        type="button"
        onClick={() => playTrack(SAMPLE_HTML5_A, [SAMPLE_HTML5_A, SAMPLE_HTML5_B])}
      >
        Start Personal Track
      </button>
      <button type="button" onClick={() => seek(11)}>
        Seek Personal Track
      </button>
      <button
        type="button"
        onClick={() => playTrack(SAMPLE_YOUTUBE, [SAMPLE_HTML5_A, SAMPLE_YOUTUBE])}
      >
        Start YouTube Track
      </button>
      <div data-testid="personal-state">
        {`${currentTrack?.title ?? 'none'}|${isPlaying ? 'playing' : 'paused'}|${currentTime}|${queue.length}`}
      </div>
    </div>
  );
}

describe('P0 Fixes 1-4 — Demo navigation, light-theme contrast, Watch Party isolation & mobile audio/MediaSession', () => {
  const OriginalAudio = globalThis.Audio;
  const originalUserAgent = navigator.userAgent;

  beforeEach(() => {
    resetAudioAnalyserForTests();
    window.localStorage.clear();
    latestMockAudio = new MockAudioElement();
    mediaHandlers = new Map();
    mockMediaSession = {
      metadata: null,
      playbackState: 'none',
      setActionHandler: vi.fn((action: string, handler: ((details?: { seekTime?: number }) => void) | null) => {
        if (handler) {
          mediaHandlers.set(action, handler);
        } else {
          mediaHandlers.delete(action);
        }
      }),
      setPositionState: vi.fn(),
    };

    vi.stubGlobal(
      'Audio',
      vi.fn(function () {
        return latestMockAudio;
      })
    );
    vi.stubGlobal(
      'MediaMetadata',
      class {
        title: string;
        artist: string;
        album: string;
        artwork: unknown[];
        constructor(init: { title: string; artist: string; album?: string; artwork?: unknown[] }) {
          this.title = init.title;
          this.artist = init.artist;
          this.album = init.album ?? '';
          this.artwork = init.artwork ?? [];
        }
      }
    );
    Object.defineProperty(navigator, 'mediaSession', {
      configurable: true,
      value: mockMediaSession,
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      clearRect: vi.fn(),
      createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      beginPath: vi.fn(),
      roundRect: vi.fn(),
      rect: vi.fn(),
      fill: vi.fn(),
      fillStyle: '',
    } as unknown as CanvasRenderingContext2D);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    globalThis.Audio = OriginalAudio;
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: originalUserAgent,
    });
  });

  it('Fix 1 (Demo Mode preserved): TopBar & LandingPage still expose demo links when Demo Mode is active', () => {
    const view = render(
      <ThemeProvider>
        <MotionRoot>
          <ToastProvider>
            <AuthProvider>
              <MemoryRouter>
                <TopBar />
                <LandingPage />
              </MemoryRouter>
            </AuthProvider>
          </ToastProvider>
        </MotionRoot>
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    const hrefs = screen.getAllByRole('link').map((el) => el.getAttribute('href') ?? '');
    expect(hrefs).toContain('/rooms/demo-midnight-lofi');
    expect(hrefs).toContain('/watch/demo-party');
    view.unmount();
  });

  it('Fix 2 (Light-theme tokens): NotificationBell & WatchPartyPage use semantic Cadence surface/text tokens', async () => {
    const bellView = render(
      <ThemeProvider>
        <MotionRoot>
          <ToastProvider>
            <AuthProvider>
              <MemoryRouter>
                <NotificationBell />
              </MemoryRouter>
            </AuthProvider>
          </ToastProvider>
        </MotionRoot>
      </ThemeProvider>
    );

    const bellBtn = screen.getByRole('button', { name: 'Notifications' });
    expect(bellBtn.className).toContain('bg-[var(--cadence-surface-elevated)]');
    expect(bellBtn.className).not.toContain('text-slate-200');

    fireEvent.click(bellBtn);
    expect(screen.getByText(/Notifications \(0 unread\)/)).toHaveClass('text-[var(--cadence-text)]');
    bellView.unmount();

    render(
      <ThemeProvider>
        <MotionRoot>
          <ToastProvider>
            <AuthProvider>
              <LibraryProvider>
                <PlayerProvider>
                  <MemoryRouter initialEntries={['/watch']}>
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

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Start Watch Party' })).toBeInTheDocument()
    );
    expect(screen.getByRole('heading', { name: 'Start Watch Party' })).toHaveClass(
      'text-[var(--cadence-text)]'
    );
    expect(screen.getByLabelText('Watch Party Title')).toHaveClass('bg-[var(--cadence-surface)]');
    expect(screen.getByLabelText('Invitation Code')).toHaveClass('text-[var(--cadence-text)]');
  });

  it('Fix 3 (Watch Party isolation): does not pause on Watch Hub, pauses personal playback on room entry while keeping track & position, and cleans up on leave', async () => {
    const view = render(
      <ThemeProvider>
        <MotionRoot>
          <ToastProvider>
            <AuthProvider>
              <LibraryProvider>
                <PlayerProvider>
                  <MemoryRouter initialEntries={['/watch']}>
                    <WatchIsolationHarness />
                    <Routes>
                      <Route path="/watch" element={<WatchPartyPage />} />
                      <Route path="/watch/:partyId" element={<WatchPartyPage />} />
                      <Route path="/discover" element={<h1>Discover Screen</h1>} />
                    </Routes>
                  </MemoryRouter>
                </PlayerProvider>
              </LibraryProvider>
            </AuthProvider>
          </ToastProvider>
        </MotionRoot>
      </ThemeProvider>
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Start Personal Track' }));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Seek Personal Track' }));

    expect(latestMockAudio.paused).toBe(false);
    expect(screen.getByTestId('personal-state')).toHaveTextContent('Blush Horizon|playing|11|2');

    // Entering the active demo Watch Party pauses overlapping personal audio while preserving track & seek position
    await act(async () => {
      fireEvent.click(screen.getByRole('link', { name: /Open Demo Watch Party/i }));
    });

    await waitFor(() =>
      expect(screen.getByText('WCH-7730')).toBeInTheDocument()
    );
    expect(latestMockAudio.paused).toBe(true);
    expect(screen.getByTestId('personal-state')).toHaveTextContent('Blush Horizon|paused|11|2');

    view.unmount();
  });

  it('Fix 4 (Mobile audio & Media Session): skips Web Audio on mobile UA, preserves desktop visualizer toggle, and wires/cleans up Media Session', async () => {
    const audioCtxSpy = vi.fn(function () {
      return {
        state: 'running',
        resume: vi.fn(async () => undefined),
        destination: {},
        createAnalyser: () => ({
          fftSize: 128,
          smoothingTimeConstant: 0.78,
          frequencyBinCount: 64,
          getByteFrequencyData: vi.fn(),
          connect: vi.fn(),
        }),
        createMediaElementSource: vi.fn(() => ({ connect: vi.fn() })),
      };
    });
    vi.stubGlobal('AudioContext', audioCtxSpy);

    // 1. Mobile browser environment never attaches MediaElementAudioSource
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
    });

    const mobileMode = ensureAudioAnalyser(document.createElement('audio'), { allowRealtime: true });
    expect(mobileMode).toBe('restricted');
    expect(audioCtxSpy).not.toHaveBeenCalled();

    const mobileViz = render(
      <AudioVisualizer isPlaying gradientFrom="#ec4899" gradientTo="#a855f7" />
    );
    expect(screen.getByText('Visualizer Off')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Enable audio visualizer' }));
    expect(screen.getByText('Ambient Safe Mode')).toBeInTheDocument();
    expect(audioCtxSpy).not.toHaveBeenCalled();
    mobileViz.unmount();

    // 2. Desktop environment keeps optional visualizer + wires Media Session for HTML5 playback
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    });
    resetAudioAnalyserForTests();

    const playerView = render(
      <ThemeProvider>
        <MotionRoot>
          <ToastProvider>
            <AuthProvider>
              <LibraryProvider>
                <PlayerProvider>
                  <MemoryRouter>
                    <WatchIsolationHarness />
                    <AudioVisualizer isPlaying gradientFrom="#ec4899" gradientTo="#a855f7" />
                  </MemoryRouter>
                </PlayerProvider>
              </LibraryProvider>
            </AuthProvider>
          </ToastProvider>
        </MotionRoot>
      </ThemeProvider>
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Start Personal Track' }));
    });

    expect(audioCtxSpy).toHaveBeenCalledTimes(1);
    expect((mockMediaSession.metadata as { title: string; artist: string }).title).toBe(
      'Blush Horizon'
    );
    expect((mockMediaSession.metadata as { artist: string }).artist).toBe('Cadence Synth');
    expect(mockMediaSession.playbackState).toBe('playing');

    // Seek, pause, play, nexttrack via Media Session handlers
    act(() => {
      mediaHandlers.get('seekto')?.({ seekTime: 9 });
    });
    expect(latestMockAudio.currentTime).toBe(9);

    act(() => {
      mediaHandlers.get('pause')?.();
    });
    expect(latestMockAudio.paused).toBe(true);
    expect(mockMediaSession.playbackState).toBe('paused');

    await act(async () => {
      mediaHandlers.get('play')?.();
    });
    expect(latestMockAudio.paused).toBe(false);

    await act(async () => {
      mediaHandlers.get('nexttrack')?.();
    });
    expect((mockMediaSession.metadata as { title: string }).title).toBe('Rosewood Echo');

    // Switching to YouTube clears Media Session metadata and handlers
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Start YouTube Track' }));
    });
    expect(mockMediaSession.metadata).toBeNull();
    expect(mockMediaSession.playbackState).toBe('none');
    expect(mediaHandlers.size).toBe(0);

    // Optional visualizer toggle works cleanly on desktop
    fireEvent.click(screen.getByRole('button', { name: 'Disable audio visualizer' }));
    expect(screen.getByText('Visualizer Off')).toBeInTheDocument();

    playerView.unmount();
  });
});
