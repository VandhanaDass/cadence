import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ToastProvider } from '@/components/feedback/ToastProvider';
import { MotionRoot } from '@/components/motion/MotionPrimitives';
import { AuthProvider } from '@/context/AuthContext';
import { LibraryProvider } from '@/context/LibraryContext';
import { PlayerProvider } from '@/context/PlayerContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { SearchPage } from '@/pages/app/SearchPage';
import { SettingsPage } from '@/pages/app/SettingsPage';

function renderWithProviders(ui: React.ReactNode, initialEntries: string[] = ['/']) {
  return render(
    <ThemeProvider>
      <MotionRoot>
        <ToastProvider>
          <AuthProvider>
            <LibraryProvider>
              <PlayerProvider>
                <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
              </PlayerProvider>
            </LibraryProvider>
          </AuthProvider>
        </ToastProvider>
      </MotionRoot>
    </ThemeProvider>
  );
}

function SearchQuerySwitcher() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate('/search?q=Nora')}>
      Switch to Nora
    </button>
  );
}

describe('Prompt 3 Core Feature Integration', () => {
  it('validates display name and username on SettingsPage and saves privacy toggles', async () => {
    renderWithProviders(<SettingsPage />);

    const nameInput = screen.getByLabelText('Display name');
    const usernameInput = screen.getByLabelText('Username');
    const saveButton = screen.getByRole('button', { name: 'Save Changes' });

    fireEvent.change(nameInput, { target: { value: '   ' } });
    fireEvent.click(saveButton);
    expect(await screen.findByRole('alert')).toHaveTextContent('Display name is required.');

    fireEvent.change(nameInput, { target: { value: 'Cadence Listener' } });
    fireEvent.change(usernameInput, { target: { value: 'a' } });
    fireEvent.click(saveButton);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Username must be 3-24 lowercase letters, numbers, or underscores\./i
    );

    fireEvent.change(usernameInput, { target: { value: 'cadence_user' } });
    const friendSwitch = screen.getByRole('switch', { name: /Allow friend requests/i });
    const inviteSwitch = screen.getByRole('switch', { name: /Allow room invites/i });
    expect(friendSwitch).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(friendSwitch);
    expect(friendSwitch).toHaveAttribute('aria-checked', 'false');
    expect(inviteSwitch).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(saveButton);
    await waitFor(() =>
      expect(screen.getByText(/Saved locally in Demo Mode/i)).toBeInTheDocument()
    );
  });

  it('syncs SearchPage query when URL searchParams change while mounted', async () => {
    renderWithProviders(
      <Routes>
        <Route
          path="/search"
          element={
            <>
              <SearchQuerySwitcher />
              <SearchPage />
            </>
          }
        />
      </Routes>,
      ['/search?q=Moonlit']
    );

    const searchInput = screen.getByLabelText('Unified search');
    expect(searchInput).toHaveValue('Moonlit');
    expect(await screen.findByText('Moonlit Cassette')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Switch to Nora' }));
    expect(searchInput).toHaveValue('Nora');
    expect(await screen.findByText('Glass Horizon')).toBeInTheDocument();
  });
});
