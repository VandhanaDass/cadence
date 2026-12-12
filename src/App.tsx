import { Suspense, lazy, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LibraryProvider } from './context/LibraryContext';
import { PlayerProvider } from './context/PlayerContext';
import { ThemeProvider } from './context/ThemeContext';
import { TooltipProvider } from './components/ui/Tooltip';
import { ToastProvider } from './components/feedback/ToastProvider';
import { MotionRoot } from './components/motion/MotionPrimitives';
import { PublicLayout } from './layouts/PublicLayout';
import { AppLayout } from './layouts/AppLayout';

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
    <div className="flex min-h-[40vh] items-center justify-center">
      <div className="flex items-center gap-2.5 text-xs font-medium text-slate-300">
        <Loader2 className="h-4 w-4 animate-spin text-violet-400" />
        <span>Loading view...</span>
      </div>
    </div>
  );
}

/**
 * Protects private account/creation routes when Supabase Auth is configured.
 * Allows local demo exploration when Supabase .env is not yet configured.
 */
function ProtectedRoute({ children }: { children: ReactNode }) {
  const { authStatus } = useAuth();
  const location = useLocation();

  if (authStatus === 'loading') {
    return <RouteLoader />;
  }

  if (authStatus === 'signed_out') {
    return (
      <Navigate
        to={`/login?redirect=${encodeURIComponent(location.pathname + location.search)}`}
        replace
      />
    );
  }

  return <>{children}</>;
}

/**
 * Prevents signed-in users from revisiting login/signup/forgot-password pages,
 * routing new signups through /onboarding first if needed without redirect loops.
 */
function GuestOnlyRoute({ children }: { children: ReactNode }) {
  const { authStatus, profile, passwordRecoveryPending } = useAuth();

  if (authStatus === 'loading') {
    return <RouteLoader />;
  }

  if (authStatus === 'authenticated' && !passwordRecoveryPending) {
    return <Navigate to={profile.onboardingCompleted ? '/dashboard' : '/onboarding'} replace />;
  }

  return <>{children}</>;
}

export function App() {
  return (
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
                          <Route path="/rooms/join" element={<JoinRoomPage />} />
                          <Route path="/rooms/:roomId" element={<ListeningRoomPage />} />
                          <Route path="/watch" element={<WatchPartyPage />} />
                          <Route path="/watch/:partyId" element={<WatchPartyPage />} />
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
  );
}

export default App;
