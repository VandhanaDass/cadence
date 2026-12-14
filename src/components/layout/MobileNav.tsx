import { NavLink } from 'react-router-dom';
import { Compass, Disc3, Home, Radio, Tv } from 'lucide-react';
import { allowDemoMode, isSupabaseConfigured } from '@/lib/env';

const useDemoRoutes = allowDemoMode && !isSupabaseConfigured;

const MOBILE_ITEMS = [
  { label: 'Home', to: '/home', icon: Home },
  { label: 'Discover', to: '/discover', icon: Compass },
  { label: 'Player', to: '/player', icon: Disc3 },
  { label: 'Rooms', to: '/rooms', icon: Radio },
  { label: 'Watch', to: useDemoRoutes ? '/watch/demo-party' : '/watch', icon: Tv },
];

export function MobileNav() {
  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-[var(--cadence-z-nav)] grid grid-cols-5 border-t border-[var(--cadence-border)] bg-[var(--cadence-backdrop-bar)] px-2 py-1.5 backdrop-blur-xl lg:hidden"
    >
      {MOBILE_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              `flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl py-1 text-[11px] font-medium transition-colors ${
                isActive
                  ? 'text-[var(--cadence-accent-primary)] font-semibold'
                  : 'text-[var(--cadence-text-muted)] hover:text-[var(--cadence-text)]'
              }`
            }
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
