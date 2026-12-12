import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@/context/ThemeContext';
import { MotionRoot } from '@/components/motion/MotionPrimitives';
import { ToastProvider } from '@/components/feedback/ToastProvider';
import { AuthProvider } from '@/context/AuthContext';
import { LibraryProvider } from '@/context/LibraryContext';
import { PlayerProvider, usePlayer } from '@/context/PlayerContext';
import { MiniPlayerSlot } from '@/components/layout/MiniPlayerSlot';
import { PlayerPage } from '@/pages/app/PlayerPage';
import * as tracksService from '@/services/tracksService';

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

  playImpl: () => Promise<void> = async () => {
    this.paused = false;
    this.emit('playing');
  };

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
  play() {
    return this.playImpl();
  }
  pause() {
    this.paused = true;
    this.emit('pause');
  }
  removeAttribute(attr: string) {
    if (attr === 'src') this.src = '';
  }
}

let latestMockAudio: MockAudioElement;

function TestHarness() {
  const { playTrack } = usePlayer();
  return (
    <div>
      <button
        type="button"
        onClick={() =>
          playTrack({
            id: 'missing-url-track',
            title: 'Broken Audio',
            artist: 'Test',
            album: 'Test',
            genre: 'Test',
            duration: '00:10',
            durationSeconds: 10,
            bpm: 100,
            audioUrl: '',
            gradientFrom: '#7c3aed',
            gradientTo: '#38bdf8',
            sourceNote: 'Test',
          })
        }
      >
        Play Invalid Track
      </button>
      <PlayerPage />
      <MiniPlayerSlot />
    </div>
  );
}

function renderPlayer() {
  return render(
    <ThemeProvider>
      <MotionRoot>
        <ToastProvider>
          <AuthProvider>
            <LibraryProvider>
              <PlayerProvider>
                <MemoryRouter initialEntries={['/player']}>
                  <Routes>
                    <Route path="/player" element={<TestHarness />} />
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
}

describe('PlayerContext, PlayerPage, MiniPlayer & Visualizer', () => {
  const OriginalAudio = globalThis.Audio;

  beforeEach(() => {
    latestMockAudio = new MockAudioElement();
    vi.stubGlobal(
      'Audio',
      vi.fn(function () {
        return latestMockAudio;
      })
    );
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
  });

  it('controls playback, seek, volume, mute, shuffle, repeat, ended auto-advance & deduplicates history', async () => {
    const historySpy = vi
      .spyOn(tracksService, 'recordListeningHistory')
      .mockResolvedValue(undefined);

    renderPlayer();

    await waitFor(() =>
      expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent('Moonlit Cassette')
    );

    // Start playback
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Play' })[0]);
    });
    expect(latestMockAudio.paused).toBe(false);
    expect(latestMockAudio.crossOrigin).toBe('anonymous');
    expect(historySpy).toHaveBeenCalledTimes(1);

    // Pause and resume same loaded track -> history must NOT duplicate
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Pause' })[0]);
    });
    expect(latestMockAudio.paused).toBe(true);

    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Play' })[0]);
    });
    expect(historySpy).toHaveBeenCalledTimes(1);

    // Seek slider updates audio currentTime
    fireEvent.change(screen.getByLabelText('Track progress'), { target: { value: '7.5' } });
    expect(latestMockAudio.currentTime).toBe(7.5);

    // Volume and mute controls
    fireEvent.change(screen.getByLabelText('Volume'), { target: { value: '0.4' } });
    expect(latestMockAudio.volume).toBe(0.4);
    fireEvent.click(screen.getByRole('button', { name: 'Mute' }));
    expect(latestMockAudio.muted).toBe(true);

    // Shuffle + Repeat cycle
    fireEvent.click(screen.getByRole('button', { name: 'Enable shuffle' }));
    expect(screen.getByText('Shuffle On')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Repeat All' }));
    expect(screen.getByRole('button', { name: 'Repeat One' })).toBeInTheDocument();

    // Repeat One restarts same track on ended
    await act(async () => {
      latestMockAudio.currentTime = 16;
      latestMockAudio.emit('ended');
    });
    expect(latestMockAudio.currentTime).toBe(0);

    // Disable shuffle, switch repeat off, and emit ended -> auto-advances to track #2
    fireEvent.click(screen.getByRole('button', { name: 'Disable shuffle' }));
    fireEvent.click(screen.getByRole('button', { name: 'Repeat One' })); // Repeat Off
    await act(async () => {
      latestMockAudio.emit('ended');
    });
    await waitFor(() =>
      expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent('Orbital Drift')
    );
    expect(historySpy).toHaveBeenCalledTimes(2);
  });

  it('reorders queue, clears to empty state, restores tracks, and handles invalid source & autoplay block', async () => {
    renderPlayer();

    await waitFor(() =>
      expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent('Moonlit Cassette')
    );

    // Reorder queue item #1 down
    fireEvent.click(screen.getByRole('button', { name: 'Move Moonlit Cassette down' }));
    expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent('Moonlit Cassette');

    // Clear queue -> Empty state -> Restore
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByText('No track loaded in player')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Load Sample Tracks' }));
    await waitFor(() =>
      expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent('Moonlit Cassette')
    );

    // Missing audioUrl produces visible alert instead of crashing
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Play Invalid Track' }));
    });
    expect(screen.getAllByRole('alert')[0]).toHaveTextContent(/Missing audio URL/);

    // Browser autoplay NotAllowedError on a valid track leaves player paused with clear message
    latestMockAudio.playImpl = async () => {
      throw new DOMException('NotAllowed', 'NotAllowedError');
    };
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Next track' })[0]);
    });
    expect(screen.getAllByRole('alert')[0]).toHaveTextContent(/Browser blocked playback/);
    expect(latestMockAudio.paused).toBe(true);
  });
});
