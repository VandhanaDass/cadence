import { NavLink } from 'react-router-dom';
import {
  Compass,
  Disc3,
  Heart,
  Home,
  Library,
  ListMusic,
  PlusCircle,
  Radio,
  Search,
  Settings,
  Tv,
  User,
  Users,
} from 'lucide-react';
import { Logo } from '../common/Logo';
import { useAuth } from '@/context/AuthContext';
import { allowDemoMode, isSupabaseConfigured } from '@/lib/env';

const PRIMARY_NAV = [
  { label: 'Home', to: '/home', icon: Home },
  { label: 'Discover', to: '/discover', icon: Compass },
  { label: 'Search', to: '/search', icon: Search },
  { label: 'Player', to: '/player', icon: Disc3 },
];

const LIBRARY_NAV = [
  { label: 'Library', to: '/library', icon: Library },
  { label: 'Playlists', to: '/playlists', icon: ListMusic },
  { label: 'Favourites', to: '/favorites', icon: Heart },
];

const useDemoRoutes = allowDemoMode && !isSupabaseConfigured;

const SOCIAL_NAV = [
  { label: 'Listening Rooms', to: '/rooms', icon: Users },
  { label: 'Create Room', to: '/rooms/create', icon: PlusCircle },
  {
    label: useDemoRoutes ? 'Live Room' : 'Join Room',
    to: useDemoRoutes ? '/rooms/demo-midnight-lofi' : '/rooms/join',
    icon: Radio,
  },
  {
    label: 'Watch Party',
    to: useDemoRoutes ? '/watch/demo-party' : '/watch',
    icon: Tv,
  },
];

const ACCOUNT_NAV = [
  { label: 'Profile', to: '/profile', icon: User },
  { label: 'Settings', to: '/settings', icon: Settings },
];

function NavSection({
  title,
  items,
}: {
  title: string;
  items: { label: string; to: string; icon: typeof Home }[];
}) {
  return (
    <div className="space-y-1">
      <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--cadence-text-muted)]">
        {title}
      </p>
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/rooms'}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                isActive
                  ? 'border border-[var(--cadence-accent-soft-border)] bg-[var(--cadence-accent-soft)] text-[var(--cadence-text)] shadow-[var(--cadence-shadow-sm)]'
                  : 'border border-transparent text-[var(--cadence-text-secondary)] hover:bg-[var(--cadence-surface-muted)] hover:text-[var(--cadence-text)]'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{item.label}</span>
          </NavLink>
        );
      })}
    </div>
  );
}

export function Sidebar() {
  const { authStatus } = useAuth();

  return (
    <aside
      aria-label="Application navigation"
      className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-[var(--cadence-divider)] lg:bg-[var(--cadence-bg-elevated)]"
    >
      <div className="flex h-16 items-center border-b border-[var(--cadence-divider)] px-5">
        <Logo to="/" size="md" />
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
        <NavSection title="Browse" items={PRIMARY_NAV} />
        <NavSection title="Library" items={LIBRARY_NAV} />
        <NavSection title="Social Sync" items={SOCIAL_NAV} />
        <NavSection title="Account" items={ACCOUNT_NAV} />
      </div>

      <div className="border-t border-[var(--cadence-divider)] p-4">
        <div
          style={{ background: 'var(--cadence-gradient-card-highlight)' }}
          className="rounded-2xl border border-[var(--cadence-accent-soft-border)] p-3.5"
        >
          <p className="text-xs font-semibold text-[var(--cadence-text)]">
            {authStatus === 'authenticated' ? 'Cloud Session Active' : 'Cadence — Listen. Watch. Connect.'}
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-[var(--cadence-text-muted)]">
            {authStatus === 'authenticated'
              ? 'Synced listening rooms, playlists, and real-time chat enabled.'
              : 'Exploring with sample audio and local multi-tab room sync.'}
          </p>
        </div>
      </div>
    </aside>
  );
}
