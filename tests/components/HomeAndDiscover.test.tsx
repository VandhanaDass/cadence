import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@/context/ThemeContext';
import { MotionRoot } from '@/components/motion/MotionPrimitives';
import { ToastProvider } from '@/components/feedback/ToastProvider';
import { AuthProvider } from '@/context/AuthContext';
import { LibraryProvider } from '@/context/LibraryContext';
import { PlayerProvider } from '@/context/PlayerContext';
import { HomePage } from '@/pages/app/HomePage';
import { DiscoverPage } from '@/pages/app/DiscoverPage';

function renderAppPage(ui: React.ReactNode) {
  return render(
    <ThemeProvider>
      <MotionRoot>
        <ToastProvider>
          <AuthProvider>
            <LibraryProvider>
              <PlayerProvider>
                <MemoryRouter>{ui}</MemoryRouter>
              </PlayerProvider>
            </LibraryProvider>
          </AuthProvider>
        </ToastProvider>
      </MotionRoot>
    </ThemeProvider>
  );
}

describe('HomePage & DiscoverPage Milestone 4', () => {
  it('renders HomePage personalized header, shortcuts, genres, artists, and honest empty states', async () => {
    renderAppPage(<HomePage />);

    await waitFor(() =>
      expect(screen.getByText('Popular Genres')).toBeInTheDocument()
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Welcome back');
    expect(screen.getByText(/Cadence .* Listen\. Watch\. Connect\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Create Room/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Join Room/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Discover Music/i })).toBeInTheDocument();
    expect(screen.getByText('Popular Artists')).toBeInTheDocument();
    expect(screen.getByText('Discover Together')).toBeInTheDocument();
    expect(screen.getByText('No real listening history recorded yet')).toBeInTheDocument();
    expect(screen.getByText('No active public rooms on backend')).toBeInTheDocument();
  });

  it('supports debounced search, suggestions, clear-search, and empty/reset state on DiscoverPage', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderAppPage(<DiscoverPage />);

    await waitFor(() =>
      expect(screen.getByText('Moonlit Cassette')).toBeInTheDocument()
    );

    const searchInput = screen.getByLabelText('Filter discovery tracks');
    fireEvent.change(searchInput, { target: { value: 'Nora' } });

    await act(async () => {
      vi.advanceTimersByTime(300);
    });

    await waitFor(() =>
      expect(screen.getByText(/Matching Tracks \(1\)/)).toBeInTheDocument()
    );
    expect(screen.getByText('Glass Horizon')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(searchInput).toHaveValue('');

    fireEvent.change(searchInput, { target: { value: 'does-not-exist-anywhere' } });
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByText('No matching tracks, artists, or playlists')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reset Filters' }));
    await waitFor(() =>
      expect(screen.getByText('Moonlit Cassette')).toBeInTheDocument()
    );
    vi.useRealTimers();
  });
});
