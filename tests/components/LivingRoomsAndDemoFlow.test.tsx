import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@/context/ThemeContext';
import { MotionRoot } from '@/components/motion/MotionPrimitives';
import { ToastProvider } from '@/components/feedback/ToastProvider';
import { AuthProvider } from '@/context/AuthContext';
import { LibraryProvider } from '@/context/LibraryContext';
import { PlayerProvider } from '@/context/PlayerContext';
import { CreateRoomPage } from '@/pages/social/CreateRoomPage';
import { ListeningRoomPage } from '@/pages/social/ListeningRoomPage';
import { WatchPartyPage } from '@/pages/social/WatchPartyPage';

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
    this.listeners.get(type)?.forEach((cb) => cb());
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

function renderRoutes(initialPath: string) {
  return render(
    <ThemeProvider>
      <MotionRoot>
        <ToastProvider>
          <AuthProvider>
            <PlayerProvider>
              <LibraryProvider>
                <MemoryRouter initialEntries={[initialPath]}>
                  <Routes>
                    <Route path="/rooms/create" element={<CreateRoomPage />} />
                    <Route path="/rooms/:roomId" element={<ListeningRoomPage />} />
                    <Route path="/watch/:partyId" element={<WatchPartyPage />} />
                    <Route path="/rooms" element={<h1>Rooms Directory</h1>} />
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

describe('Living Rooms & WatchParty UI Integration', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal(
      'Audio',
      vi.fn(function () {
        return new MockAudioElement();
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('creates a Living Room with selected atmosphere theme and switches themes inside the room', async () => {
    renderRoutes('/rooms/create');

    fireEvent.change(screen.getByLabelText('Room name'), {
      target: { value: 'Twilight Test Lounge' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Road Trip/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Create Listening Room' }));

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Twilight Test Lounge')
    );

    const stage = document.querySelector('[data-living-theme]');
    expect(stage).toHaveAttribute('data-living-theme', 'road-trip');

    // Host switches themes inside Living Room
    fireEvent.click(screen.getByRole('button', { name: 'Study' }));
    await waitFor(() => expect(stage).toHaveAttribute('data-living-theme', 'study'));

    fireEvent.click(screen.getByRole('button', { name: 'Chill' }));
    await waitFor(() => expect(stage).toHaveAttribute('data-living-theme', 'chill'));

    // Send a reaction -> floating reaction appears inside Living Room stage
    fireEvent.click(screen.getByRole('button', { name: /Fire/i }));
    expect(await screen.findByLabelText('Live room reactions')).toBeInTheDocument();
  });

  it('keeps member theme controls read-only and supports collaborative song requests', async () => {
    renderRoutes('/rooms/demo-midnight-lofi?role=member&name=MemberGuest');

    await waitFor(() =>
      expect(screen.getByText('Listener Mode (Read-Only)')).toBeInTheDocument()
    );

    // Theme pills and host playback controls are read-only for members
    expect(screen.getByRole('button', { name: 'Road Trip' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Room (play|pause)/i })).toBeDisabled();

    // Collaborative song request posts request message cleanly
    const requestBtn = screen.getByRole('button', { name: /Request Moonlit Cassette/i });
    fireEvent.click(requestBtn);
    expect(await screen.findByText(/Song request: Moonlit Cassette/i)).toBeInTheDocument();
  });

  it('clarifies Watch Party UI-driven ambient glow without claiming audio frequency analysis', async () => {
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
          getVideoData: () => ({ title: 'Demo Video', video_id: 'dQw4w9WgXcQ' }),
        };
      }),
      PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 },
    });

    renderRoutes('/watch/demo-party');
    expect(
      await screen.findByText(/UI-driven ambient glow \(YouTube audio is isolated by IFrame security\)/i)
    ).toBeInTheDocument();
  });
});
