import { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Compass,
  Disc3,
  Heart,
  Home,
  Library,
  ListMusic,
  LogOut,
  Menu,
  Plus,
  Radio,
  Search,
  Settings,
  Tv,
  User,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Logo } from '../common/Logo';
import { Badge } from '../common/Badge';
import { Avatar } from '../ui/Avatar';
import { NotificationBell } from '../ui/NotificationBell';
import { ThemeToggle } from '../ui/ThemeToggle';

function getDrawerLinks(isDemoMode: boolean) {
  return [
    { label: 'Home Dashboard', to: '/home', icon: Home },
    { label: 'Discover Music', to: '/discover', icon: Compass },
    { label: 'Search', to: '/search', icon: Search },
    { label: 'Music Player', to: '/player', icon: Disc3 },
    { label: 'Library', to: '/library', icon: Library },
    { label: 'Playlists', to: '/playlists', icon: ListMusic },
    { label: 'Favourites', to: '/favorites', icon: Heart },
    { label: 'Listening Rooms', to: '/rooms', icon: Users },
    ...(isDemoMode ? [{ label: 'Live Room', to: '/rooms/demo-midnight-lofi', icon: Radio }] : []),
    { label: 'Watch Party', to: isDemoMode ? '/watch/demo-party' : '/watch', icon: Tv },
    { label: 'Profile', to: '/profile', icon: User },
    { label: 'Settings', to: '/settings', icon: Settings },
  ];
}

export function TopBar() {
  const navigate = useNavigate();
  const { authStatus, isDemoMode, profile, signOut } = useAuth();
  const drawerLinks = getDrawerLinks(isDemoMode);
  const [query, setQuery] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);

  const initials = profile.displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    navigate(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/search');
  }

  async function handleSignOut() {
    try {
      await signOut();
    } finally {
      navigate('/login', { replace: true });
    }
  }

  return (
    <>
      <header className="sticky top-0 z-[var(--cadence-z-sticky)] flex h-16 items-center justify-between gap-3 border-b border-[var(--cadence-divider)] bg-[var(--cadence-backdrop-bar)] px-4 backdrop-blur-xl sm:px-6">
        <div className="flex items-center gap-2.5 lg:hidden">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] text-[var(--cadence-text)] hover:bg-[var(--cadence-surface-hover)] cursor-pointer"
            aria-label="Open navigation menu"
            aria-expanded={drawerOpen}
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>
          <Logo to="/" size="sm" />
        </div>

        <form onSubmit={handleSearchSubmit} className="hidden sm:flex flex-1 max-w-md items-center">
          <div className="relative w-full">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cadence-text-muted)]"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tracks, artists, rooms, or codes..."
              aria-label="Search music and rooms"
              className="h-10 w-full rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface)] pl-10 pr-4 text-xs text-[var(--cadence-text)] placeholder:text-[var(--cadence-text-muted)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
            />
          </div>
        </form>

        <div className="flex items-center gap-2 sm:gap-2.5">
          <Link
            to="/search"
            aria-label="Search"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] text-[var(--cadence-text-secondary)] hover:bg-[var(--cadence-surface-hover)] sm:hidden"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </Link>

          <ThemeToggle />

          <div className="hidden md:block">
            <Badge
              variant={
                authStatus === 'authenticated'
                  ? 'emerald'
                  : isDemoMode
                    ? 'violet'
                    : 'amber'
              }
            >
              {authStatus === 'authenticated'
                ? 'Cloud Synced'
                : isDemoMode
                  ? 'Demo Mode'
                  : 'Auth Required'}
            </Badge>
          </div>

          <Link
            to="/rooms"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] px-3 text-xs font-medium text-[var(--cadence-text)] transition hover:bg-[var(--cadence-surface-hover)]"
          >
            <Radio className="h-3.5 w-3.5 text-[var(--cadence-accent-cyan)]" aria-hidden="true" />
            <span className="hidden sm:inline">Rooms</span>
          </Link>

          <Link
            to="/rooms/create"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 px-3 text-xs font-semibold text-white shadow-[var(--cadence-shadow-glow)] transition hover:brightness-110"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Create Room</span>
          </Link>

          <NotificationBell />

          {authStatus === 'authenticated' && (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              aria-label="Sign out"
              title="Sign out"
              className="hidden sm:flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] text-[var(--cadence-text-secondary)] hover:bg-[var(--cadence-surface-hover)] hover:text-[var(--cadence-text)] cursor-pointer"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <Link
            to="/profile"
            aria-label="User profile"
            className="rounded-full transition hover:ring-2 hover:ring-violet-400/50"
          >
            <Avatar initials={initials || 'AM'} src={profile.avatarUrl} size="sm" online />
          </Link>
        </div>
      </header>

      {/* Mobile / Tablet Navigation Drawer */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Navigation drawer"
          className="fixed inset-0 z-[var(--cadence-z-drawer)] flex lg:hidden"
        >
          <div
            className="fixed inset-0 bg-[var(--cadence-scrim)] backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-[var(--cadence-border)] bg-[var(--cadence-bg-elevated)] p-4 shadow-[var(--cadence-shadow-elevated)]">
            <div className="flex items-center justify-between border-b border-[var(--cadence-divider)] pb-4">
              <Logo to="/" size="sm" />
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--cadence-surface-muted)] text-[var(--cadence-text)] cursor-pointer"
                aria-label="Close navigation menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 flex-1 space-y-1 overflow-y-auto">
              {drawerLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setDrawerOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                        isActive
                          ? 'border border-[var(--cadence-accent-soft-border)] bg-[var(--cadence-accent-soft)] text-[var(--cadence-text)]'
                          : 'text-[var(--cadence-text-secondary)] hover:bg-[var(--cadence-surface-muted)] hover:text-[var(--cadence-text)]'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[var(--cadence-divider)] pt-4">
              <Link
                to="/login"
                onClick={() => setDrawerOpen(false)}
                className="rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface)] py-2 text-center text-xs font-semibold text-[var(--cadence-text)]"
              >
                Log in
              </Link>
              <Link
                to="/signup"
                onClick={() => setDrawerOpen(false)}
                className="rounded-xl bg-violet-600 py-2 text-center text-xs font-semibold text-white"
              >
                Sign up
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
