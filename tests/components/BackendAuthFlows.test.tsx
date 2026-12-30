import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@/context/ThemeContext';
import { MotionRoot } from '@/components/motion/MotionPrimitives';
import { ToastProvider } from '@/components/feedback/ToastProvider';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { GuestOnlyRoute, ProtectedRoute } from '@/App';
import { LoginPage } from '@/pages/auth/LoginPage';
import { ResetPasswordPage } from '@/pages/auth/ResetPasswordPage';

const apiMocks = vi.hoisted(() => ({
  apiRequest: vi.fn<
    (path: string, options?: { method?: string; auth?: boolean; body?: unknown }) => Promise<unknown>
  >(),
  clearAuthTokens: vi.fn(),
  accessToken: null as string | null,
  refreshToken: null as string | null,
}));

vi.mock('@/lib/env', () => ({
  allowDemoMode: true,
  isBackendConfigured: true,
  isSupabaseConfigured: false,
  isProductionMissingSupabase: false,
  supabaseConfigError: null,
}));

vi.mock('@/lib/apiClient', () => ({
  apiRequest: apiMocks.apiRequest,
  clearAuthTokens: () => {
    apiMocks.accessToken = null;
    apiMocks.refreshToken = null;
    apiMocks.clearAuthTokens();
  },
  getAccessToken: () => apiMocks.accessToken,
  getRefreshToken: () => apiMocks.refreshToken,
  setAuthTokenPersistence: vi.fn(),
  setAuthTokens: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  getSupabaseClient: () => null,
  clearAuthSessionStorage: vi.fn(),
  setAuthSessionPersistence: vi.fn(),
}));

vi.mock('@/lib/socketClient', () => ({
  disconnectSocketClient: vi.fn(),
}));

function renderResetPage(entry: string) {
  window.history.replaceState(null, '', entry);
  return render(
    <ThemeProvider>
      <MotionRoot>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={[entry]}>
              <Routes>
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/forgot-password" element={<h1>Forgot Password</h1>} />
                <Route path="/login" element={<h1>Login Reached</h1>} />
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </MotionRoot>
    </ThemeProvider>
  );
}

describe('Backend-mode password reset while signed out', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.accessToken = null;
    apiMocks.refreshToken = null;
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('accepts a backend reset token without an authenticated session and redirects to login', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    apiMocks.apiRequest.mockImplementation(async (path: string) => {
      if (path === '/api/auth/reset-password') return { ok: true };
      throw new Error(`Unexpected API call: ${path}`);
    });

    renderResetPage('/reset-password?token=valid-reset-token');

    await waitFor(() => expect(screen.getByLabelText('New password')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('New password'), {
      target: { value: 'NewCadence123!' },
    });
    fireEvent.change(screen.getByLabelText('Confirm new password'), {
      target: { value: 'NewCadence123!' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Update Password' }));
    });

    await waitFor(() =>
      expect(apiMocks.apiRequest).toHaveBeenCalledWith('/api/auth/reset-password', {
        method: 'POST',
        auth: false,
        body: { token: 'valid-reset-token', newPassword: 'NewCadence123!' },
      })
    );
    await waitFor(() =>
      expect(screen.getByText(/Password updated! Redirecting you to the login screen/)).toBeInTheDocument()
    );
    // Signed-out reset must not attempt an authenticated logout API call.
    expect(apiMocks.apiRequest).not.toHaveBeenCalledWith('/api/auth/logout', expect.anything());

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(screen.getByRole('heading', { name: 'Login Reached' })).toBeInTheDocument();
  });

  it('shows the backend token error while keeping the reset form available', async () => {
    apiMocks.apiRequest.mockImplementation(async (path: string) => {
      if (path === '/api/auth/reset-password') {
        throw new Error('Password reset token is invalid or expired.');
      }
      throw new Error(`Unexpected API call: ${path}`);
    });

    renderResetPage('/reset-password?token=invalid-token');
    await waitFor(() => expect(screen.getByLabelText('New password')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('New password'), {
      target: { value: 'NewCadence123!' },
    });
    fireEvent.change(screen.getByLabelText('Confirm new password'), {
      target: { value: 'NewCadence123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Update Password' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Password reset token is invalid or expired.'
      )
    );
    expect(screen.getByLabelText('New password')).toBeInTheDocument();
    expect(screen.queryByText(/Password updated!/)).not.toBeInTheDocument();
  });

  it('still requires a token from the recovery link when signed out', async () => {
    renderResetPage('/reset-password');

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        /Open this page from a valid Supabase password recovery link sent to your email/
      )
    );
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Request Password Reset Link' })).toBeInTheDocument();
  });
});

function BackendHomeProbe() {
  const { authStatus, signOut } = useAuth();
  const navigate = useNavigate();
  async function handleSignOut() {
    try {
      await signOut();
    } finally {
      navigate('/login', { replace: true });
    }
  }
  return (
    <div>
      <h1>Home {authStatus}</h1>
      <button type="button" onClick={() => void handleSignOut()}>
        Sign out
      </button>
    </div>
  );
}

function BackendLoginProbe() {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <div>
      <h1>{`Login ${location.pathname}${location.search}`}</h1>
      <LoginPage />
      <button type="button" onClick={() => navigate('/dashboard')}>
        Visit dashboard
      </button>
    </div>
  );
}

describe('Backend-mode explicit sign-out navigation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.accessToken = 'test-access-token';
    apiMocks.refreshToken = 'test-refresh-token';
    window.localStorage.clear();
    window.sessionStorage.clear();
    apiMocks.apiRequest.mockImplementation(async (path: string) => {
      if (path === '/api/auth/me') {
        return {
          user: {
            id: 'user-1',
            email: 'logout@example.com',
            profile: {
              id: 'user-1',
              username: 'logout_tester',
              displayName: 'Logout Tester',
              avatarUrl: null,
              bio: '',
              onboardingCompleted: true,
              favoriteGenres: [],
            },
            settings: {
              privateRoomsDefault: true,
              showListeningActivity: true,
              allowFriendRequests: true,
              allowRoomInvites: true,
              joinNotifications: true,
              reactionSounds: false,
              themeAccent: 'violet-sky',
              themeMode: 'dark',
            },
          },
        };
      }
      if (path === '/api/auth/logout') return { ok: true };
      throw new Error(`Unexpected API call: ${path}`);
    });
  });

  it('lands on clean /login and restores return URLs for subsequent guest visits', async () => {
    render(
      <ThemeProvider>
        <MotionRoot>
          <ToastProvider>
            <AuthProvider>
              <MemoryRouter initialEntries={['/home']}>
                <Routes>
                  <Route
                    path="/home"
                    element={
                      <ProtectedRoute>
                        <BackendHomeProbe />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/dashboard"
                    element={
                      <ProtectedRoute>
                        <h1>Dashboard</h1>
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/login"
                    element={
                      <GuestOnlyRoute>
                        <BackendLoginProbe />
                      </GuestOnlyRoute>
                    }
                  />
                </Routes>
              </MemoryRouter>
            </AuthProvider>
          </ToastProvider>
        </MotionRoot>
      </ThemeProvider>
    );

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Home authenticated' })).toBeInTheDocument()
    );
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Login /login' })).toBeInTheDocument()
    );
    expect(apiMocks.apiRequest).toHaveBeenCalledWith('/api/auth/logout', {
      method: 'POST',
      body: { refreshToken: 'test-refresh-token' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Visit dashboard' }));
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: 'Login /login?redirect=%2Fdashboard' })
      ).toBeInTheDocument()
    );
  });
});
