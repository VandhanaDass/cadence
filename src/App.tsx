import { Suspense, lazy, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { AppErrorBoundary } from './components/common/AppErrorBoundary';
import { LinkButton } from './components/common/Button';
import { MusicLoader } from './components/common/MusicLoader';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LibraryProvider } from './context/LibraryContext';
import { PlayerProvider } from './context/PlayerContext';
import { ThemeProvider } from './context/ThemeContext';
import { TooltipProvider } from './components/ui/Tooltip';
import { ToastProvider } from './components/feedback/ToastProvider';
import { MotionRoot } from './components/motion/MotionPrimitives';
import { PublicLayout } from './layouts/PublicLayout';
import { AppLayout } from './layouts/AppLayout';
import { sanitizeRedirectPath } from './lib/authValidation';

const LandingPage = lazy(() =>
  import('./pages/LandingPage').then((m) => ({ default: m.LandingPage }))
);
const SignUpPage = lazy(() =>
  import('./pages/auth/SignUpPage').then((m) => ({ default: m.SignUpPage }))
);
const LoginPage = lazy(() =>
  import('./pages/auth/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const ForgotPasswordPage = lazy(() =>
  import('./pages/auth/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage }))
);
const ResetPasswordPage = lazy(() =>
  import('./pages/auth/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage }))
);
const OnboardingPage = lazy(() =>
  import('./pages/auth/OnboardingPage').then((m) => ({ default: m.OnboardingPage }))
);
const HomePage = lazy(() =>
  import('./pages/app/HomePage').then((m) => ({ default: m.HomePage }))
);
const DiscoverPage = lazy(() =>
  import('./pages/app/DiscoverPage').then((m) => ({ default: m.DiscoverPage }))
);
const SearchPage = lazy(() =>
  import('./pages/app/SearchPage').then((m) => ({ default: m.SearchPage }))
);
const PlayerPage = lazy(() =>
  import('./pages/app/PlayerPage').then((m) => ({ default: m.PlayerPage }))
);
const LibraryPage = lazy(() =>
  import('./pages/app/LibraryPage').then((m) => ({ default: m.LibraryPage }))
);
const PlaylistsPage = lazy(() =>
  import('./pages/app/PlaylistsPage').then((m) => ({ default: m.PlaylistsPage }))
);
const PlaylistDetailPage = lazy(() =>
  import('./pages/app/PlaylistDetailPage').then((m) => ({ default: m.PlaylistDetailPage }))
);
const FavoritesPage = lazy(() =>
  import('./pages/app/FavoritesPage').then((m) => ({ default: m.FavoritesPage }))
);
const ProfilePage = lazy(() =>
  import('./pages/app/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const SettingsPage = lazy(() =>
  import('./pages/app/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const RoomsHubPage = lazy(() =>
  import('./pages/social/RoomsHubPage').then((m) => ({ default: m.RoomsHubPage }))
);
const CreateRoomPage = lazy(() =>
  import('./pages/social/CreateRoomPage').then((m) => ({ default: m.CreateRoomPage }))
);
const JoinRoomPage = lazy(() =>
  import('./pages/social/JoinRoomPage').then((m) => ({ default: m.JoinRoomPage }))
);
const ListeningRoomPage = lazy(() =>
  import('./pages/social/ListeningRoomPage').then((m) => ({ default: m.ListeningRoomPage }))
);
const WatchPartyPage = lazy(() =>
  import('./pages/social/WatchPartyPage').then((m) => ({ default: m.WatchPartyPage }))
);

function RouteLoader() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center px-4">
      <MusicLoader variant="vinyl" label="Loading Cadence..." />
    </div>
  );
}

/**
 * Protects private account/creation routes when Supabase Auth is configured.
 * Allows local Demo Mode only on local development origins; blocks unconfigured
 * non-local production deployments with an explicit configuration error.
 */
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { authStatus, isDemoMode, configError, signedOutExplicitly } = useAuth();
  const location = useLocation();

  if (authStatus === 'loading') {
    return <RouteLoader />;
  }

  if (authStatus === 'signed_out') {
    if (signedOutExplicitly) {
      return <Navigate to="/login" replace />;
    }
    return (
      <Navigate
        to={`/login?redirect=${encodeURIComponent(
          location.pathname + location.search + location.hash
        )}`}
        replace
      />
    );
  }

  if (authStatus === 'unconfigured' && !isDemoMode) {
    return (
      <div className="mx-auto flex min-h-[55vh] max-w-xl items-center justify-center px-4 py-12">
        <div
          role="alert"
          className="glass-panel w-full space-y-4 rounded-3xl border border-[var(--cadence-error-border)] p-6 text-center shadow-[var(--cadence-shadow-elevated)]"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--cadence-error-bg)] text-[var(--cadence-error)]">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="font-display text-xl font-bold text-[var(--cadence-text)]">
            Authentication Configuration Required
          </h1>
          <p className="text-xs leading-relaxed text-[var(--cadence-text-secondary)]">
            {configError ??
              'Supabase authentication environment variables (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY) are missing in this production deployment.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <LinkButton to="/" variant="secondary" size="sm">
              Return Home
            </LinkButton>
            <LinkButton to="/discover" variant="primary" size="sm">
              Browse Public Discovery
            </LinkButton>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

/**
 * Prevents signed-in users from revisiting login/signup/forgot-password pages,
 * routing new signups through /onboarding first if needed without redirect loops.
 */
export function GuestOnlyRoute({ children }: { children: ReactNode }) {
  const { authStatus, profile, passwordRecoveryPending } = useAuth();
  const location = useLocation();

  if (authStatus === 'loading') {
    return <RouteLoader />;
  }

  if (authStatus === 'authenticated' && !passwordRecoveryPending) {
    if (!profile.onboardingCompleted) {
      return <Navigate to="/onboarding" replace />;
    }
    const target =
      location.pathname === '/login'
        ? sanitizeRedirectPath(new URLSearchParams(location.search).get('redirect'), '/dashboard')
        : '/dashboard';
    return <Navigate to={target} replace />;
  }

  return <>{children}</>;
}

export function App() {
  return (
    <AppErrorBoundary>
      <ThemeProvider>
      <MotionRoot>
        <TooltipProvider delayDuration={250}>
          <ToastProvider>
            <AuthProvider>
              <LibraryProvider>
                <PlayerProvider>
                  <BrowserRouter>
                    <Suspense fallback={<RouteLoader />}>
                      <Routes>
                        {/* Public marketing & authentication routes */}
                        <Route element={<PublicLayout />}>
                          <Route path="/" element={<LandingPage />} />
                          <Route
                            path="/signup"
                            element={
                              <GuestOnlyRoute>
                                <SignUpPage />
                              </GuestOnlyRoute>
                            }
                          />
                          <Route
                            path="/login"
                            element={
                              <GuestOnlyRoute>
                                <LoginPage />
                              </GuestOnlyRoute>
                            }
                          />
                          <Route
                            path="/forgot-password"
                            element={
                              <GuestOnlyRoute>
                                <ForgotPasswordPage />
                              </GuestOnlyRoute>
                            }
                          />
                          <Route path="/reset-password" element={<ResetPasswordPage />} />
                          <Route
                            path="/onboarding"
                            element={
                              <ProtectedRoute>
                                <OnboardingPage />
                              </ProtectedRoute>
                            }
                          />
                        </Route>

                        {/* Application shell routes */}
                        <Route element={<AppLayout />}>
                          <Route
                            path="/dashboard"
                            element={
                              <ProtectedRoute>
                                <HomePage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/home"
                            element={
                              <ProtectedRoute>
                                <HomePage />
                              </ProtectedRoute>
                            }
                          />
                          <Route path="/discover" element={<DiscoverPage />} />
                          <Route path="/search" element={<SearchPage />} />
                          <Route path="/player" element={<PlayerPage />} />
                          <Route
                            path="/library"
                            element={
                              <ProtectedRoute>
                                <LibraryPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/playlists"
                            element={
                              <ProtectedRoute>
                                <PlaylistsPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/playlists/:playlistId"
                            element={
                              <ProtectedRoute>
                                <PlaylistDetailPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/favorites"
                            element={
                              <ProtectedRoute>
                                <FavoritesPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/profile"
                            element={
                              <ProtectedRoute>
                                <ProfilePage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/settings"
                            element={
                              <ProtectedRoute>
                                <SettingsPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route path="/rooms" element={<RoomsHubPage />} />
                          <Route
                            path="/rooms/create"
                            element={
                              <ProtectedRoute>
                                <CreateRoomPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/rooms/join"
                            element={
                              <ProtectedRoute>
                                <JoinRoomPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/rooms/:roomId"
                            element={
                              <ProtectedRoute>
                                <ListeningRoomPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route path="/watch" element={<WatchPartyPage />} />
                          <Route
                            path="/watch/:partyId"
                            element={
                              <ProtectedRoute>
                                <WatchPartyPage />
                              </ProtectedRoute>
                            }
                          />
                        </Route>

                        <Route path="*" element={<Navigate to="/" replace />} />
                      </Routes>
                    </Suspense>
                  </BrowserRouter>
                </PlayerProvider>
              </LibraryProvider>
            </AuthProvider>
          </ToastProvider>
        </TooltipProvider>
      </MotionRoot>
    </ThemeProvider>
    </AppErrorBoundary>
  );
}

export default App;
