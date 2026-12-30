import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { ToastProvider } from '@/components/feedback/ToastProvider';
import { ThemeProvider } from '@/context/ThemeContext';
import { MotionRoot } from '@/components/motion/MotionPrimitives';
import { LoginPage } from '@/pages/auth/LoginPage';
import { SignUpPage } from '@/pages/auth/SignUpPage';
import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from '@/pages/auth/ResetPasswordPage';
import { SettingsPage } from '@/pages/app/SettingsPage';

type AuthCallback = (event: string, session: { user: { id: string; email: string } } | null) => void;

const mockState = {
  user: null as { id: string; email: string; user_metadata?: Record<string, unknown> } | null,
  profileRow: null as Record<string, unknown> | null,
  settingsRow: null as Record<string, unknown> | null,
  authCallback: null as AuthCallback | null,
  signInError: null as string | null,
  signUpResult: { needsConfirm: true, duplicateObfuscated: false, error: null as string | null },
  lastPersistence: true,
};

const mocks = {
  getUser: vi.fn(async () => ({
    data: { user: mockState.user },
    error: null,
  })),
  signInWithPassword: vi.fn(async ({ email }: { email: string }) => {
    if (mockState.signInError) {
      return { data: { user: null, session: null }, error: new Error(mockState.signInError) };
    }
    mockState.user = { id: 'user-1', email };
    mockState.authCallback?.('SIGNED_IN', { user: mockState.user });
    return { data: { user: mockState.user, session: { user: mockState.user } }, error: null };
  }),
  signUp: vi.fn(async ({ email }: { email: string }) => {
    if (mockState.signUpResult.error) {
      return { data: { user: null, session: null }, error: new Error(mockState.signUpResult.error) };
    }
    if (mockState.signUpResult.duplicateObfuscated) {
      return {
        data: { user: { id: 'dup', email, identities: [] }, session: null },
        error: null,
      };
    }
    return {
      data: {
        user: { id: 'user-new', email, identities: [{ id: '1' }] },
        session: mockState.signUpResult.needsConfirm ? null : { user: { id: 'user-new', email } },
      },
      error: null,
    };
  }),
  resend: vi.fn(async () => ({ error: null })),
  signOut: vi.fn(async () => {
    mockState.user = null;
    mockState.authCallback?.('SIGNED_OUT', null);
    return { error: null };
  }),
  resetPasswordForEmail: vi.fn(async () => ({ error: null })),
  updateUser: vi.fn(async () => ({ error: null })),
  rpc: vi.fn(async () => ({ data: true, error: null })),
  profileUpsert: vi.fn(async () => ({ error: null })),
  settingsUpsert: vi.fn(async () => ({ error: null })),
};

vi.mock('@/lib/env', async () => {
  const actual = await vi.importActual<typeof import('@/lib/env')>('@/lib/env');
  return {
    ...actual,
    isSupabaseConfigured: true,
    isBackendConfigured: false,
    isProductionMissingSupabase: false,
    supabaseConfigError: null,
  };
});

vi.mock('@/lib/supabase', () => ({
  setAuthSessionPersistence: (remember: boolean) => {
    mockState.lastPersistence = remember;
  },
  clearAuthSessionStorage: vi.fn(),
  getSupabaseClient: () => ({
    auth: {
      getUser: mocks.getUser,
      signInWithPassword: mocks.signInWithPassword,
      signUp: mocks.signUp,
      resend: mocks.resend,
      signOut: mocks.signOut,
      resetPasswordForEmail: mocks.resetPasswordForEmail,
      updateUser: mocks.updateUser,
      onAuthStateChange: (cb: AuthCallback) => {
        mockState.authCallback = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    },
    rpc: mocks.rpc,
    from: (table: string) => {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: mockState.profileRow, error: null }),
            }),
          }),
          upsert: mocks.profileUpsert,
        };
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: mockState.settingsRow, error: null }),
          }),
        }),
        upsert: mocks.settingsUpsert,
      };
    },
  }),
}));

function ProtectedProbe() {
  const { authStatus, profile, signOut } = useAuth();
  if (authStatus === 'loading') return <p>Checking session</p>;
  if (authStatus !== 'authenticated') return <p>Redirected away: {authStatus}</p>;
  return (
    <div>
      <h1>Home For {profile.displayName}</h1>
      <button type="button" onClick={() => void signOut()}>
        Log Out Now
      </button>
    </div>
  );
}

function renderHarness(initialEntry: string) {
  return render(
    <ThemeProvider>
      <MotionRoot>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={[initialEntry]}>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/signup" element={<SignUpPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/home" element={<ProtectedProbe />} />
                <Route path="/dashboard" element={<ProtectedProbe />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/onboarding" element={<h1>Onboarding Ready</h1>} />
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </MotionRoot>
    </ThemeProvider>
  );
}

describe('Mocked Supabase Authentication Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
    mockState.user = null;
    mockState.profileRow = {
      id: 'user-1',
      username: 'vandhana_d',
      display_name: 'Vandhana',
      avatar_url: null,
      bio: 'Music host',
      onboarding_completed: true,
      favorite_genres: ['Tamil'],
    };
    mockState.settingsRow = {
      private_rooms_default: true,
      show_listening_activity: true,
      allow_friend_requests: true,
      allow_room_invites: true,
      join_notifications: true,
      reaction_sounds: false,
      theme_accent: 'violet-sky',
      theme_mode: 'light',
    };
    mockState.signInError = null;
    mockState.signUpResult = { needsConfirm: true, duplicateObfuscated: false, error: null };
    mockState.lastPersistence = true;
  });

  it('registers with email verification, handles duplicate emails, and allows resending confirmation', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderHarness('/signup');

      fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Vandhana D' } });
      fireEvent.change(screen.getByLabelText('Email address'), {
        target: { value: 'vandhana@example.com' },
      });
      fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Cadence123' } });
      fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'Cadence123' } });
      fireEvent.click(screen.getByRole('checkbox'));
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));
      });

      await waitFor(() =>
        expect(screen.getByText(/Check your email inbox to confirm/)).toBeInTheDocument()
      );
      expect(mocks.signUp).toHaveBeenCalledTimes(1);

      expect(
        screen.getByRole('button', { name: 'Resend confirmation email (60s)' })
      ).toBeDisabled();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });

      fireEvent.click(screen.getByRole('button', { name: 'Resend confirmation email' }));
      await waitFor(() => expect(mocks.resend).toHaveBeenCalledTimes(1));

      mockState.signUpResult.duplicateObfuscated = true;
      fireEvent.click(screen.getByRole('button', { name: 'Use different email' }));
      fireEvent.change(screen.getByLabelText('Email address'), {
        target: { value: 'existing@example.com' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));
      await waitFor(() =>
        expect(screen.getByRole('alert')).toHaveTextContent(/already exists/i)
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('signs in with valid credentials, handles invalid credentials, restores profile, and signs out', async () => {
    mockState.signInError = 'Invalid login credentials';
    renderHarness('/login');

    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'vandhana@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'WrongPass1' } });
    fireEvent.click(screen.getByRole('checkbox')); // uncheck rememberSession
    fireEvent.click(screen.getByRole('button', { name: 'Log In' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Invalid email address or password.')
    );
    expect(mockState.lastPersistence).toBe(false);

    mockState.signInError = null;
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Cadence123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log In' }));

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Home For Vandhana')
    );

    fireEvent.click(screen.getByRole('button', { name: 'Log Out Now' }));
    await waitFor(() =>
      expect(screen.getByText('Redirected away: signed_out')).toBeInTheDocument()
    );
  });

  it('sends forgot-password emails, handles expired recovery links, and updates password during recovery', async () => {
    const forgot = renderHarness('/forgot-password');
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'vandhana@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send Reset Link' }));
    await waitFor(() => expect(mocks.resetPasswordForEmail).toHaveBeenCalledTimes(1));
    forgot.unmount();

    window.history.replaceState(null, '', '/reset-password#error=access_denied&error_code=otp_expired');
    const expired = renderHarness('/reset-password');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/expired/i));
    expired.unmount();

    window.history.replaceState(null, '', '/reset-password');
    renderHarness('/reset-password');
    await waitFor(() => expect(mocks.getUser).toHaveBeenCalled());
    mockState.authCallback?.('PASSWORD_RECOVERY', { user: { id: 'user-1', email: 'vandhana@example.com' } });

    await waitFor(() => expect(screen.getByLabelText('New password')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'NewCadence123' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), {
      target: { value: 'NewCadence123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Update Password' }));

    await waitFor(() => expect(mocks.updateUser).toHaveBeenCalledWith({ password: 'NewCadence123' }));
  });

  it('does not accept backend-style reset tokens while signed out in Supabase mode', async () => {
    window.history.replaceState(null, '', '/reset-password?token=example-token-1234567890');
    renderHarness('/reset-password?token=example-token-1234567890');

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(/valid Supabase password recovery link/i)
    );
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Update Password' })).not.toBeInTheDocument();
  });

  it('upserts authenticated user profile and settings truthfully on SettingsPage', async () => {
    mockState.user = { id: 'user-1', email: 'vandhana@example.com' };
    renderHarness('/settings');

    await waitFor(() =>
      expect(screen.getByLabelText('Display name')).toHaveValue('Vandhana')
    );
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Vandhana Updated' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(mocks.profileUpsert).toHaveBeenCalledTimes(1));
    expect(mocks.settingsUpsert).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText('Account profile and preferences saved to Supabase.')
    ).toBeInTheDocument();
  });
});
