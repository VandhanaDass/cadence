import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { MotionRoot } from '@/components/motion/MotionPrimitives';
import { ToastProvider } from '@/components/feedback/ToastProvider';
import { TopBar } from '@/components/layout/TopBar';
import { ThemeProvider } from '@/context/ThemeContext';
import { LandingPage } from '@/pages/LandingPage';
import { HomePage } from '@/pages/app/HomePage';

vi.mock('@/lib/env', async () => {
  const actual = await vi.importActual<typeof import('@/lib/env')>('@/lib/env');
  return {
    ...actual,
    isSupabaseConfigured: true,
    allowDemoMode: false,
    isProductionMissingSupabase: false,
  };
});

vi.mock('@/context/AuthContext', () => {
  const authValue = {
    authStatus: 'authenticated' as const,
    isDemoMode: false,
    configError: null,
    user: { id: 'user-prod-1', email: 'prod@example.com' },
    session: null,
    profile: {
      id: 'user-prod-1',
      displayName: 'Vandhana',
      username: 'vandhana',
      bio: '',
      favoriteGenres: ['Synthwave'],
      avatarUrl: '',
      onboardingCompleted: true,
    },
    settings: {
      themePreference: 'light' as const,
      themeAccent: 'violet-sky' as const,
      privacyProfileVisibility: 'public' as const,
      showListeningActivity: true,
      allowFriendRequests: true,
      allowRoomInvites: true,
    },
    pendingVerificationEmail: null,
    signUp: vi.fn(),
    resendVerificationEmail: vi.fn(),
    signIn: vi.fn(),
    signOut: vi.fn(),
    requestPasswordReset: vi.fn(),
    completePasswordReset: vi.fn(),
    updateProfile: vi.fn(),
    updateSettings: vi.fn(),
    completeOnboarding: vi.fn(),
  };

  return {
    useAuth: () => authValue,
    useOptionalAuth: () => authValue,
  };
});

vi.mock('@/services/dashboardService', () => ({
  fetchHomeDashboardData: vi.fn(async () => ({
    profile: {
      id: 'user-prod-1',
      displayName: 'Vandhana',
      username: 'vandhana',
      avatarUrl: null,
      favoriteGenres: ['Synthwave'],
      source: 'supabase' as const,
    },
    authState: 'authenticated' as const,
    showListeningActivity: true,
    recentlyPlayed: { items: [], source: 'supabase' as const, isRealHistory: true },
    recommended: { items: [], source: 'supabase' as const, label: 'Trending Music' },
    popularArtists: { items: [], source: 'supabase' as const },
    popularGenres: { items: [], source: 'supabase' as const },
    popularPlaylists: { items: [], source: 'supabase' as const },
    activeRooms: { items: [], source: 'supabase' as const, isLiveBackend: true },
    friendsActivity: { items: [], source: 'supabase' as const, isLiveBackend: true },
  })),
}));

vi.mock('@/services/socialService', () => ({
  fetchNotifications: vi.fn(async () => []),
  markAllNotificationsReadRpc: vi.fn(async () => undefined),
  markNotificationReadRpc: vi.fn(async () => undefined),
}));

function renderWithUi(ui: React.ReactNode) {
  return render(
    <ThemeProvider>
      <MotionRoot>
        <ToastProvider>
          <MemoryRouter>{ui}</MemoryRouter>
        </ToastProvider>
      </MotionRoot>
    </ThemeProvider>
  );
}

describe('P0 Fix 1 — Production navigation omits demo routes', () => {
  it('routes TopBar drawer, HomePage, and LandingPage away from demo-* IDs when isDemoMode is false', async () => {
    const { unmount } = renderWithUi(<TopBar />);

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    const drawerLinks = screen.getAllByRole('link').map((el) => el.getAttribute('href') ?? '');
    expect(drawerLinks.some((href) => href.includes('demo-midnight-lofi'))).toBe(false);
    expect(drawerLinks.some((href) => href.includes('demo-party'))).toBe(false);
    expect(drawerLinks).toContain('/rooms');
    expect(drawerLinks).toContain('/watch');
    unmount();

    const homeView = renderWithUi(<HomePage />);
    await waitFor(() => expect(screen.getByText('Popular Genres')).toBeInTheDocument());
    const homeLinks = screen.getAllByRole('link').map((el) => el.getAttribute('href') ?? '');
    expect(homeLinks.some((href) => href.includes('demo-midnight-lofi'))).toBe(false);
    expect(homeLinks.some((href) => href.includes('demo-party'))).toBe(false);
    expect(screen.getByRole('link', { name: 'Browse Listening Rooms' })).toHaveAttribute(
      'href',
      '/rooms'
    );
    expect(screen.getByRole('link', { name: 'Open Watch Parties' })).toHaveAttribute(
      'href',
      '/watch'
    );
    homeView.unmount();

    renderWithUi(<LandingPage />);
    const landingLinks = screen.getAllByRole('link').map((el) => el.getAttribute('href') ?? '');
    expect(landingLinks.some((href) => href.includes('/rooms/demo-'))).toBe(false);
    expect(landingLinks.some((href) => href.includes('/watch/demo-party'))).toBe(false);
    expect(screen.getByRole('link', { name: 'Explore Watch Parties' })).toHaveAttribute(
      'href',
      '/watch'
    );
  });
});
