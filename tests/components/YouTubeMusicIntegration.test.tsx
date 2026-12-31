import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/feedback/ToastProvider';
import { YouTubeSearchPanel } from '@/components/media/YouTubeSearchPanel';
import { MotionRoot } from '@/components/motion/MotionPrimitives';
import { AuthProvider } from '@/context/AuthContext';
import { LibraryProvider } from '@/context/LibraryContext';
import { PlayerProvider, usePlayer } from '@/context/PlayerContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { SAMPLE_TRACKS } from '@/data/mockUiData';
import * as envModule from '@/lib/env';
import { clearYouTubeSearchCache } from '@/services/youtubeSearchService';
import type { YouTubeLanguageFilter } from '@/types';

function YouTubeTestHarness() {
  const [query, setQuery] = useState('');
  const [language, setLanguage] = useState<YouTubeLanguageFilter>('all');
  const { currentTrack, isPlaying, error, volume, isMuted, playTrack, setVolume, toggleMute, seek } =
    usePlayer();

  return (
    <div>
      <input
        aria-label="YouTube search box"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <span data-testid="active-track-title">{currentTrack?.title ?? 'none'}</span>
      <span data-testid="active-provider">{currentTrack?.provider ?? 'html5'}</span>
      <span data-testid="is-playing">{String(isPlaying)}</span>
      <span data-testid="player-error">{error ?? ''}</span>
      <span data-testid="volume-level">{String(volume)}</span>
      <span data-testid="muted-state">{String(isMuted)}</span>
      <button type="button" onClick={() => playTrack(SAMPLE_TRACKS[0], SAMPLE_TRACKS)}>
        Play Local WAV
      </button>
      <button type="button" onClick={() => setVolume(0.45)}>
        Set Volume 45
      </button>
      <button type="button" onClick={toggleMute}>
        Toggle Mute
      </button>
      <button type="button" onClick={() => seek(42)}>
        Seek 42
      </button>

      <YouTubeSearchPanel
        query={query}
        language={language}
        onLanguageChange={setLanguage}
        onSelectSuggestion={setQuery}
      />
    </div>
  );
}

describe('YouTubeSearchPanel & PlayerContext YouTube IFrame integration', () => {
  let lastYtCallbacks: {
    onReady?: (e: { target: Record<string, unknown> }) => void;
    onStateChange?: (e: { target: Record<string, unknown>; data: number }) => void;
    onError?: (e: { data: number }) => void;
  } = {};
  let ytInstanceCount = 0;
  let mockYtPlayer: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    clearYouTubeSearchCache();
    window.sessionStorage.clear();
    ytInstanceCount = 0;
    lastYtCallbacks = {};

    mockYtPlayer = {
      loadVideoById: vi.fn(),
      cueVideoById: vi.fn(),
      playVideo: vi.fn(),
      pauseVideo: vi.fn(),
      seekTo: vi.fn(),
      setVolume: vi.fn(),
      getVolume: vi.fn(() => 80),
      mute: vi.fn(),
      unMute: vi.fn(),
      isMuted: vi.fn(() => false),
      getCurrentTime: vi.fn(() => 12),
      getDuration: vi.fn(() => 240),
      getPlayerState: vi.fn(() => 1),
      destroy: vi.fn(),
    };

    const FakeYTPlayer = vi.fn(function (_el: unknown, opts: { events?: typeof lastYtCallbacks }) {
      ytInstanceCount += 1;
      lastYtCallbacks = opts.events ?? {};
      return mockYtPlayer;
    });

    (window as unknown as { YT?: unknown }).YT = {
      Player: FakeYTPlayer,
      PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 },
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete (window as unknown as { YT?: unknown }).YT;
  });

  function renderHarness() {
    return render(
      <ThemeProvider>
        <MotionRoot>
          <ToastProvider>
            <AuthProvider>
              <LibraryProvider>
                <PlayerProvider>
                  <MemoryRouter>
                    <YouTubeTestHarness />
                  </MemoryRouter>
                </PlayerProvider>
              </LibraryProvider>
            </AuthProvider>
          </ToastProvider>
        </MotionRoot>
      </ThemeProvider>
    );
  }

  it('searches via proxy, paginates nextPageToken, plays visibly in YT dock, handles error 150, and preserves HTML5 audio fallback', async () => {
    vi.spyOn(envModule, 'hasYouTubeSearchProxy', 'get').mockReturnValue(true);
    vi.spyOn(envModule, 'youtubeSearchEndpoint', 'get').mockReturnValue(
      'https://example.supabase.co/functions/v1/youtube-search'
    );

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [
              {
                videoId: 'tamVid00001',
                snippet: { title: 'Vaseegara', channelTitle: 'Think Music' },
                contentDetails: { duration: 'PT4M10S' },
                status: { embeddable: true },
              },
              {
                videoId: 'noEmbed0002',
                snippet: { title: 'Restricted Song', channelTitle: 'Label Channel' },
                contentDetails: { duration: 'PT3M00S' },
                status: { embeddable: false },
              },
            ],
            nextPageToken: 'NEXT_PAGE_TOK',
            totalResults: 40,
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [
              {
                videoId: 'engVid00003',
                snippet: { title: 'Shape of You', channelTitle: 'Ed Sheeran' },
                contentDetails: { duration: 'PT3M53S' },
                status: { embeddable: true },
              },
            ],
            nextPageToken: null,
            totalResults: 40,
          }),
          { status: 200 }
        )
      );

    renderHarness();

    fireEvent.change(screen.getByLabelText('YouTube search box'), {
      target: { value: 'Vaseegara' },
    });

    await waitFor(() => expect(screen.getByText('Vaseegara')).toBeInTheDocument());
    expect(screen.getByText('Restricted Song')).toBeInTheDocument();

    // Test pagination Load More
    fireEvent.click(screen.getByRole('button', { name: 'Load More Results' }));
    await waitFor(() => expect(screen.getByText('Shape of You')).toBeInTheDocument());

    // Play embeddable YouTube video and verify visible dock + YT player controls
    fireEvent.click(screen.getByRole('button', { name: 'Play Vaseegara' }));
    await waitFor(() => expect(ytInstanceCount).toBe(1));

    act(() => {
      lastYtCallbacks.onReady?.({ target: mockYtPlayer });
      lastYtCallbacks.onStateChange?.({ target: mockYtPlayer, data: 1 });
    });

    expect(screen.getByTestId('active-track-title')).toHaveTextContent('Vaseegara');
    expect(screen.getByTestId('active-provider')).toHaveTextContent('youtube');
    expect(screen.getByTestId('is-playing')).toHaveTextContent('true');
    expect(screen.getByTestId('cadence-youtube-player-dock')).toHaveAttribute(
      'aria-label',
      'Official YouTube video player'
    );

    fireEvent.click(screen.getByRole('button', { name: 'Set Volume 45' }));
    expect(mockYtPlayer.setVolume).toHaveBeenCalledWith(45);

    fireEvent.click(screen.getByRole('button', { name: 'Seek 42' }));
    expect(mockYtPlayer.seekTo).toHaveBeenCalledWith(42, true);

    fireEvent.click(screen.getByRole('button', { name: 'Toggle Mute' }));
    expect(mockYtPlayer.mute).toHaveBeenCalled();

    // Selecting a non-embeddable result surfaces official error & Open on YouTube without faking playback
    fireEvent.click(screen.getByRole('button', { name: 'Play Restricted Song' }));
    expect(screen.getByTestId('player-error')).toHaveTextContent(/Embedding is disabled/i);
    expect(screen.getByTestId('is-playing')).toHaveTextContent('false');

    // Switching back to local sample WAV stops YouTube and preserves HTML5 audio playback
    fireEvent.click(screen.getByRole('button', { name: 'Play Local WAV' }));
    expect(mockYtPlayer.pauseVideo).toHaveBeenCalled();
    expect(screen.getByTestId('active-track-title')).toHaveTextContent('Moonlit Cassette');
    expect(screen.getByTestId('active-provider')).toHaveTextContent('html5');
  });

  it('displays API quota error cleanly and allows Retry', async () => {
    vi.spyOn(envModule, 'hasYouTubeSearchProxy', 'get').mockReturnValue(true);
    vi.spyOn(envModule, 'youtubeSearchEndpoint', 'get').mockReturnValue(
      'https://example.supabase.co/functions/v1/youtube-search'
    );

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: 'quota_exceeded', message: 'Daily search quota exceeded.' }),
          { status: 429 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [
              {
                videoId: 'hinVid00001',
                snippet: { title: 'Tum Hi Ho', channelTitle: 'T-Series' },
                contentDetails: { duration: 'PT4M22S' },
                status: { embeddable: true },
              },
            ],
            nextPageToken: null,
            totalResults: 1,
          }),
          { status: 200 }
        )
      );

    renderHarness();

    fireEvent.change(screen.getByLabelText('YouTube search box'), {
      target: { value: 'Tum Hi Ho' },
    });

    await waitFor(() =>
      expect(screen.getByText('YouTube Daily API Quota Reached')).toBeInTheDocument()
    );

    fireEvent.click(screen.getByRole('button', { name: /Retry Search/i }));
    await waitFor(() => expect(screen.getByText('Tum Hi Ho')).toBeInTheDocument());
  });

  it('closes the floating YouTube video dock via the X button and stops playback without clearing track state', async () => {
    vi.spyOn(envModule, 'hasYouTubeSearchProxy', 'get').mockReturnValue(true);
    vi.spyOn(envModule, 'youtubeSearchEndpoint', 'get').mockReturnValue(
      'https://example.supabase.co/functions/v1/youtube-search'
    );

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          items: [
            {
              videoId: 'closeVid001',
              snippet: { title: 'Closeable Song', channelTitle: 'Cadence Channel' },
              contentDetails: { duration: 'PT3M10S' },
              status: { embeddable: true },
            },
          ],
          nextPageToken: null,
          totalResults: 1,
        }),
        { status: 200 }
      )
    );

    renderHarness();

    fireEvent.change(screen.getByLabelText('YouTube search box'), {
      target: { value: 'Closeable Song' },
    });
    await waitFor(() => expect(screen.getByText('Closeable Song')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Play Closeable Song' }));
    await waitFor(() =>
      expect(screen.getByTestId('active-track-title')).toHaveTextContent('Closeable Song')
    );

    const dock = screen.getByTestId('cadence-youtube-player-dock');
    expect(dock.className).not.toContain('opacity-0');

    const closeBtn = screen.getByRole('button', { name: 'Close video player' });
    fireEvent.click(closeBtn);

    expect(mockYtPlayer.pauseVideo).toHaveBeenCalled();
    expect(screen.getByTestId('is-playing')).toHaveTextContent('false');
    expect(screen.getByTestId('active-track-title')).toHaveTextContent('Closeable Song');
    expect(dock.className).toContain('opacity-0');
    expect(screen.queryByRole('button', { name: 'Close video player' })).not.toBeInTheDocument();
  });
});
