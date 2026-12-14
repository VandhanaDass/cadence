import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/context/AuthContext';
import { PlayerProvider, usePlayer } from '@/context/PlayerContext';
import { MiniPlayerSlot } from '@/components/layout/MiniPlayerSlot';
import { SignUpPage } from '@/pages/auth/SignUpPage';
import { ToastProvider } from '@/components/feedback/ToastProvider';
import { ThemeProvider } from '@/context/ThemeContext';
import { MotionRoot } from '@/components/motion/MotionPrimitives';
import * as envModule from '@/lib/env';
import * as supabaseModule from '@/lib/supabase';
import { registerCatalogTracks, supabaseMusicProvider } from '@/services/musicProvider';
import { cacheSessionYouTubeTracks } from '@/services/youtubeSearchService';
import type { PlayerTrack } from '@/types';

const mockHtml5TrackRow = {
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
  created_at: '2026-12-13T08:07:52Z',
};

const mockLeakedYoutubeRow = {
  id: '1b908f58-ad8c-45cd-a132-c17796ae075b',
  title: 'Other User Private YouTube Song',
  artist_name: 'Some Channel',
  artwork_url: 'https://i.ytimg.com/vi/abc123def45/hqdefault.jpg',
  audio_url: 'https://www.youtube.com/watch?v=abc123def45',
  duration_seconds: 210,
  genre: 'YouTube Music',
  source_info: 'Official YouTube IFrame Player',
  provider: 'youtube',
  youtube_video_id: 'abc123def45',
  embeddable: true,
  created_at: '2026-12-14T06:54:42Z',
};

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
  load() {}
  async play() {
    this.paused = false;
  }
  pause() {
    this.paused = true;
  }
  removeAttribute(attr: string) {
    if (attr === 'src') this.src = '';
  }
}

describe('Cross-user playback isolation & Sign-up cooldown regression suite', () => {
  const OriginalAudio = globalThis.Audio;

  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.stubGlobal(
      'Audio',
      vi.fn(function () {
        return new MockAudioElement();
      })
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    globalThis.Audio = OriginalAudio;
  });

  it('excludes user-added YouTube tracks from public discovery catalogue and keeps anonymous mini-player empty', async () => {
    vi.spyOn(envModule, 'isSupabaseConfigured', 'get').mockReturnValue(true);
    vi.spyOn(envModule, 'allowDemoMode', 'get').mockReturnValue(false);
    vi.spyOn(envModule, 'isProductionMissingSupabase', 'get').mockReturnValue(false);

    const eqSpy = vi.fn();
    const mockClient = {
      auth: {
        getUser: vi.fn(async () => ({ data: { user: null }, error: null })),
        onAuthStateChange: vi.fn(() => ({
          data: { subscription: { unsubscribe: vi.fn() } },
        })),
        signOut: vi.fn(async () => ({ error: null })),
      },
      from: (table: string) => {
        if (table === 'tracks') {
          const chain = {
            eq: (col: string, val: unknown) => {
              eqSpy(col, val);
              return chain;
            },
            order: () => ({
              // Even if the backend mock still returned a youtube row, client-side guard filters it out too
              limit: async () => ({
                data: [mockLeakedYoutubeRow, mockHtml5TrackRow],
                error: null,
              }),
            }),
          };
          return { select: () => chain };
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
    };

    vi.spyOn(supabaseModule, 'getSupabaseClient').mockReturnValue(
      mockClient as unknown as ReturnType<typeof supabaseModule.getSupabaseClient>
    );

    const catalogue = await supabaseMusicProvider.loadCatalogue();
    expect(eqSpy).toHaveBeenCalledWith('provider', 'html5');
    expect(catalogue.tracks.map((t) => t.id)).toEqual([mockHtml5TrackRow.id]);

    render(
      <MemoryRouter>
        <AuthProvider>
          <PlayerProvider>
            <MiniPlayerSlot />
          </PlayerProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('mini-player')).toHaveTextContent('No track selected');
    });
    expect(screen.getByTestId('mini-player')).not.toHaveTextContent('Other User Private YouTube Song');
    expect(screen.getByTestId('mini-player')).not.toHaveTextContent('Moonlit Cassette');
  });

  it('clears personal playback state on sign-out while preserving room sync playback', async () => {
    vi.spyOn(envModule, 'isSupabaseConfigured', 'get').mockReturnValue(true);
    vi.spyOn(envModule, 'allowDemoMode', 'get').mockReturnValue(false);
    vi.spyOn(envModule, 'isProductionMissingSupabase', 'get').mockReturnValue(false);

    let authCallback: ((event: string, session: { user: { id: string; email: string } } | null) => void) | null =
      null;

    const mockClient = {
      auth: {
        getUser: vi.fn(async () => ({
          data: { user: { id: 'user-a', email: 'usera@example.com' } },
          error: null,
        })),
        onAuthStateChange: vi.fn((cb) => {
          authCallback = cb;
          return { data: { subscription: { unsubscribe: vi.fn() } } };
        }),
        signOut: vi.fn(async () => ({ error: null })),
      },
      from: (table: string) => {
        if (table === 'tracks') {
          const chain = {
            eq: () => chain,
            order: () => ({ limit: async () => ({ data: [mockHtml5TrackRow], error: null }) }),
          };
          return { select: () => chain };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
              order: () => ({ limit: async () => ({ data: [], error: null }) }),
            }),
            limit: async () => ({ data: [], error: null }),
          }),
        };
      },
    };

    vi.spyOn(supabaseModule, 'getSupabaseClient').mockReturnValue(
      mockClient as unknown as ReturnType<typeof supabaseModule.getSupabaseClient>
    );

    const personalTrack: PlayerTrack = {
      id: mockHtml5TrackRow.id,
      title: mockHtml5TrackRow.title,
      artist: mockHtml5TrackRow.artist_name,
      album: 'Catalogue',
      genre: 'Lo-Fi Beats',
      durationSeconds: 16,
      duration: '00:16',
      bpm: 100,
      artworkUrl: null,
      audioUrl: '/audio/moonlit-cassette.wav',
      gradientFrom: '#7c3aed',
      gradientTo: '#38bdf8',
      sourceNote: 'Catalogue',
    };

    const roomTrack: PlayerTrack = {
      id: '00000000-0000-4000-8000-000000000002',
      title: 'Orbital Drift',
      artist: 'Vesper Wave',
      album: 'Room Queue',
      genre: 'Synthwave',
      durationSeconds: 16,
      duration: '00:16',
      bpm: 100,
      artworkUrl: null,
      audioUrl: '/audio/orbital-drift.wav',
      gradientFrom: '#4f46e5',
      gradientTo: '#c084fc',
      sourceNote: 'Room Sync',
    };

    function Probe() {
      const { playTrack, syncApplyState, queue, catalog } = usePlayer();
      return (
        <div>
          <span data-testid="queue-len">{queue.length}</span>
          <span data-testid="catalog-len">{catalog.length}</span>
          <button
            type="button"
            onClick={() => {
              registerCatalogTracks([personalTrack]);
              cacheSessionYouTubeTracks([
                {
                  ...personalTrack,
                  id: 'yt:priv123456',
                  provider: 'youtube',
                  youtubeVideoId: 'priv123456',
                },
              ]);
              playTrack(personalTrack);
            }}
          >
            Play Personal Track
          </button>
          <button type="button" onClick={() => void syncApplyState(roomTrack, 4, true)}>
            Apply Room Sync
          </button>
        </div>
      );
    }

    render(
      <MemoryRouter>
        <AuthProvider>
          <PlayerProvider>
            <Probe />
            <MiniPlayerSlot />
          </PlayerProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('mini-player')).toHaveTextContent('No track selected');
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Play Personal Track' }));
    });
    expect(screen.getByTestId('mini-player')).toHaveTextContent('Moonlit Cassette');
    expect(screen.getByTestId('queue-len')).toHaveTextContent('1');

    // Signing out clears personal playback state & session caches completely
    await act(async () => {
      authCallback?.('SIGNED_OUT', null);
    });

    await waitFor(() => {
      expect(screen.getByTestId('mini-player')).toHaveTextContent('No track selected');
    });
    expect(screen.getByTestId('queue-len')).toHaveTextContent('0');

    // Legitimate room sync still loads and plays the room track when authorized
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Apply Room Sync' }));
    });
    expect(screen.getByTestId('mini-player')).toHaveTextContent('Orbital Drift');
  });

  it('prevents duplicate sign-up submissions and enforces 60s resend cooldown', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(envModule, 'isSupabaseConfigured', 'get').mockReturnValue(true);
    vi.spyOn(envModule, 'allowDemoMode', 'get').mockReturnValue(false);
    vi.spyOn(envModule, 'isProductionMissingSupabase', 'get').mockReturnValue(false);

    const signUpSpy = vi.fn(async () => ({
      data: { user: { id: 'new-user-1', identities: [{ id: 'id-1' }] }, session: null },
      error: null,
    }));
    const resendSpy = vi.fn(async () => ({ data: {}, error: null }));

    const mockClient = {
      auth: {
        getUser: vi.fn(async () => ({ data: { user: null }, error: null })),
        onAuthStateChange: vi.fn(() => ({
          data: { subscription: { unsubscribe: vi.fn() } },
        })),
        signUp: signUpSpy,
        resend: resendSpy,
      },
      rpc: vi.fn(async () => ({ data: true, error: null })),
    };

    vi.spyOn(supabaseModule, 'getSupabaseClient').mockReturnValue(
      mockClient as unknown as ReturnType<typeof supabaseModule.getSupabaseClient>
    );

    render(
      <MemoryRouter>
        <ThemeProvider>
          <MotionRoot>
            <ToastProvider>
              <AuthProvider>
                <SignUpPage />
              </AuthProvider>
            </ToastProvider>
          </MotionRoot>
        </ThemeProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Full name/i), { target: { value: 'Priya Nair' } });
    fireEvent.change(screen.getByLabelText(/Username/i), { target: { value: 'priya_nair' } });
    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: 'priya@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'CadencePass123' },
    });
    fireEvent.change(screen.getByLabelText(/^Confirm password$/i), {
      target: { value: 'CadencePass123' },
    });
    fireEvent.click(screen.getByRole('checkbox'));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));
    });

    await waitFor(() => {
      expect(signUpSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/Confirmation Email Sent/i)).toBeInTheDocument();
    });

    const submitBtn = screen.getByRole('button', { name: /Confirmation Email Sent/i });
    expect(submitBtn).toBeDisabled();

    // Form resubmission for the same email must not trigger a duplicate /signup call
    fireEvent.submit(submitBtn.closest('form')!);
    expect(signUpSpy).toHaveBeenCalledTimes(1);

    // Resend button enforces 60s countdown
    const resendBtn = screen.getByRole('button', { name: /Resend confirmation email \(60s\)/i });
    expect(resendBtn).toBeDisabled();

    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });

    const readyResendBtn = screen.getByRole('button', { name: /^Resend confirmation email$/i });
    expect(readyResendBtn).not.toBeDisabled();

    await act(async () => {
      fireEvent.click(readyResendBtn);
      await Promise.resolve();
    });

    expect(resendSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /Resend confirmation email \(60s\)/i })).toBeDisabled();
  });
});
