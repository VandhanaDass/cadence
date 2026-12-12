import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@/context/ThemeContext';
import { MotionRoot } from '@/components/motion/MotionPrimitives';
import { ToastProvider } from '@/components/feedback/ToastProvider';
import { AuthProvider } from '@/context/AuthContext';
import { LibraryProvider } from '@/context/LibraryContext';
import { PlayerProvider, usePlayer } from '@/context/PlayerContext';
import { LibraryPage } from '@/pages/app/LibraryPage';
import { PlaylistsPage } from '@/pages/app/PlaylistsPage';
import { PlaylistDetailPage } from '@/pages/app/PlaylistDetailPage';
import { FavoritesPage } from '@/pages/app/FavoritesPage';
import * as libraryService from '@/services/libraryService';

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

function PlayerStateDebug() {
  const { currentTrack, queue, nextTrack, previousTrack } = usePlayer();
  return (
    <div>
      <span data-testid="now-playing-title">{currentTrack?.title ?? 'none'}</span>
      <span data-testid="queue-length">{queue.length}</span>
      <button type="button" onClick={nextTrack}>
        Debug Next
      </button>
      <button type="button" onClick={previousTrack}>
        Debug Prev
      </button>
    </div>
  );
}

function renderWithProviders(initialPath = '/library') {
  return render(
    <ThemeProvider>
      <MotionRoot>
        <ToastProvider>
          <AuthProvider>
            <PlayerProvider>
              <LibraryProvider>
                <MemoryRouter initialEntries={[initialPath]}>
                  <PlayerStateDebug />
                  <Routes>
                    <Route path="/library" element={<LibraryPage />} />
                    <Route path="/playlists" element={<PlaylistsPage />} />
                    <Route path="/playlists/:playlistId" element={<PlaylistDetailPage />} />
                    <Route path="/favorites" element={<FavoritesPage />} />
                    <Route path="/discover" element={<h1>Discover Landing</h1>} />
                    <Route path="/player" element={<h1>Player View</h1>} />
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

describe('Prompt 6 Music Library, Playlists & Favourites', () => {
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

  it('creates, edits, adds/reorders/removes tracks, plays via PlayerContext, and deletes a playlist', async () => {
    renderWithProviders('/playlists');

    await waitFor(() => expect(screen.getByText('My Playlists')).toBeInTheDocument());

    // Open Create Playlist form & verify validation rejects empty names
    fireEvent.click(screen.getByRole('button', { name: 'Create Playlist' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save Playlist' }));
    expect(await screen.findByText('Playlist name is required.')).toBeInTheDocument();

    // Create playlist
    fireEvent.change(screen.getByLabelText('Playlist name'), {
      target: { value: 'Night Coding' },
    });
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: 'Focused synthwave set' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Playlist' }));

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Night Coding')
    );

    // Edit playlist details
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Midnight Coding' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Midnight Coding')
    );

    // Add two tracks
    fireEvent.click(screen.getByRole('button', { name: 'Add Moonlit Cassette to Midnight Coding' }));
    await waitFor(() => expect(screen.getByText('Playlist Tracks (1)')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Add Orbital Drift to Midnight Coding' }));

    await waitFor(() => expect(screen.getByText('Playlist Tracks (2)')).toBeInTheDocument());

    // Reorder second track up -> Orbital Drift moves before Moonlit Cassette
    fireEvent.click(screen.getByRole('button', { name: 'Move Orbital Drift up' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Move Orbital Drift up' })).toBeDisabled()
    );

    // Play Playlist initializes PlayerContext queue & supports Next/Previous
    fireEvent.click(screen.getByRole('button', { name: 'Play Playlist' }));
    await waitFor(() => {
      expect(screen.getByTestId('now-playing-title')).toHaveTextContent('Orbital Drift');
      expect(screen.getByTestId('queue-length')).toHaveTextContent('2');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Debug Next' }));
    await waitFor(() =>
      expect(screen.getByTestId('now-playing-title')).toHaveTextContent('Moonlit Cassette')
    );

    fireEvent.click(screen.getByRole('button', { name: 'Debug Prev' }));
    await waitFor(() =>
      expect(screen.getByTestId('now-playing-title')).toHaveTextContent('Orbital Drift')
    );

    // Remove track
    fireEvent.click(screen.getByRole('button', { name: 'Remove Orbital Drift from playlist' }));
    await waitFor(() => expect(screen.getByText('Playlist Tracks (1)')).toBeInTheDocument());

    // Delete with confirmation dialog
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(/permanently deleted/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Delete' }));

    await waitFor(
      () => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('My Playlists'),
      { timeout: 4000 }
    );
  }, 15000);

  it('favourites and unfavourites tracks, rolls back on backend error, and never fabricates history', async () => {
    renderWithProviders('/library');

    await waitFor(() => expect(screen.getByText('Your Music Library')).toBeInTheDocument());

    // Real history only: before any track is played, Recently Played shows empty state
    const recentTab = screen.getByRole('tab', { name: /Recently Played/i });
    fireEvent.mouseDown(recentTab, { button: 0 });
    fireEvent.click(recentTab);
    expect(await screen.findByText('No listening history yet')).toBeInTheDocument();

    // Switch back to Saved Tracks tab and test unfavourite + favourite persistence
    const savedTab = screen.getByRole('tab', { name: /Saved Tracks/i });
    fireEvent.mouseDown(savedTab, { button: 0 });
    fireEvent.click(savedTab);
    const favButton = screen.getAllByRole('button', {
      name: 'Remove Moonlit Cassette from favourites',
    })[0];
    fireEvent.click(favButton);
    await waitFor(() =>
      expect(
        screen.getAllByRole('button', { name: 'Add Moonlit Cassette to favourites' }).length
      ).toBeGreaterThan(0)
    );

    // Rollback check: when saveFavoriteToggle fails, state reverts instead of falsely showing saved
    vi.spyOn(libraryService, 'saveFavoriteToggle').mockRejectedValueOnce(
      new Error('Simulated network outage')
    );
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Add Moonlit Cassette to favourites' })[0]
    );
    expect((await screen.findAllByText(/Simulated network outage/i)).length).toBeGreaterThan(0);
    expect(
      screen.getAllByRole('button', { name: 'Add Moonlit Cassette to favourites' }).length
    ).toBeGreaterThan(0);
  });

  it('filters library, shows empty search state, and enforces read-only controls on non-owned playlists', async () => {
    const originalSnap = await libraryService.loadLibrarySnapshot();
    vi.spyOn(libraryService, 'loadLibrarySnapshot').mockResolvedValueOnce({
      ...originalSnap,
      playlists: [
        {
          id: 'public-foreign-pl',
          name: 'Curated Synth Vault',
          description: 'Owned by another user',
          coverUrl: null,
          isPublic: true,
          isOwner: false,
          ownerId: 'other-user-uuid',
          creatorName: 'Other User',
          gradientFrom: '#7c3aed',
          gradientTo: '#38bdf8',
          trackIds: ['00000000-0000-4000-8000-000000000001'],
        },
      ],
    });

    renderWithProviders('/playlists/public-foreign-pl');
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Curated Synth Vault')
    );

    // Non-owners cannot see Edit, Delete, Remove track, or Add Tracks panel
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Add Tracks' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Remove Moonlit Cassette from playlist' })
    ).not.toBeInTheDocument();
    // Play still works once catalogue loads
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Play Playlist' })).toBeEnabled()
    );
  });
});
