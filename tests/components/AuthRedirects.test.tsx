import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GuestOnlyRoute, ProtectedRoute } from '@/App';

const authState = vi.hoisted(() => ({
  authStatus: 'authenticated' as 'authenticated' | 'signed_out' | 'loading' | 'unconfigured',
  profile: { onboardingCompleted: true },
  passwordRecoveryPending: false,
  isDemoMode: false,
  configError: null as string | null,
  signedOutExplicitly: false,
}));

vi.mock('@/context/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('@/context/AuthContext')>('@/context/AuthContext');
  return {
    ...actual,
    useAuth: () => authState,
    useOptionalAuth: () => authState,
  };
});

function LocationEcho() {
  const location = useLocation();
  return <h1>{`Location: ${location.pathname}${location.search}${location.hash}`}</h1>;
}

function renderRoutes(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path="/login"
          element={
            <GuestOnlyRoute>
              <>
                <LocationEcho />
                <h1>Login Form</h1>
              </>
            </GuestOnlyRoute>
          }
        />
        <Route
          path="/signup"
          element={
            <GuestOnlyRoute>
              <h1>Signup Form</h1>
            </GuestOnlyRoute>
          }
        />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <LocationEcho />
            </ProtectedRoute>
          }
        />
        <Route path="/onboarding" element={<LocationEcho />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('Auth route redirects', () => {
  beforeEach(() => {
    authState.authStatus = 'authenticated';
    authState.profile = { onboardingCompleted: true };
    authState.passwordRecoveryPending = false;
    authState.isDemoMode = false;
    authState.configError = null;
    authState.signedOutExplicitly = false;
  });

  it('honors a safe login redirect including query string and hash', () => {
    renderRoutes('/login?redirect=%2Fdashboard%3Ffrom%3De2e%23queue');
    expect(
      screen.getByRole('heading', { name: 'Location: /dashboard?from=e2e#queue' })
    ).toBeInTheDocument();
  });

  it('falls back to the dashboard for unsafe login redirect targets', () => {
    renderRoutes('/login?redirect=%2F%2Fevil.example%2Fphish');
    expect(screen.getByRole('heading', { name: 'Location: /dashboard' })).toBeInTheDocument();
  });

  it('sends authenticated users with incomplete onboarding to onboarding', () => {
    authState.profile = { onboardingCompleted: false };
    renderRoutes('/login?redirect=%2Fdashboard%3Ffrom%3De2e');
    expect(screen.getByRole('heading', { name: 'Location: /onboarding' })).toBeInTheDocument();
  });

  it('only honors the redirect parameter on the login route', () => {
    renderRoutes('/signup?redirect=%2Fdashboard%3Ffrom%3De2e');
    expect(screen.getByRole('heading', { name: 'Location: /dashboard' })).toBeInTheDocument();
  });

  it('preserves query and hash when redirecting signed-out protected routes to login', () => {
    authState.authStatus = 'signed_out';
    renderRoutes('/dashboard?from=e2e#queue');
    expect(
      screen.getByRole('heading', {
        name: 'Location: /login?redirect=%2Fdashboard%3Ffrom%3De2e%23queue',
      })
    ).toBeInTheDocument();
  });

  it('redirects explicitly signed-out users to a clean login URL', () => {
    authState.authStatus = 'signed_out';
    authState.signedOutExplicitly = true;
    renderRoutes('/dashboard?from=e2e#queue');
    expect(screen.getByRole('heading', { name: 'Location: /login' })).toBeInTheDocument();
  });
});
