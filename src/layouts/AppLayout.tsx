import type { ReactNode } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from '../components/layout/Sidebar';
import { TopBar } from '../components/layout/TopBar';
import { MobileNav } from '../components/layout/MobileNav';
import { MiniPlayerSlot } from '../components/layout/MiniPlayerSlot';
import { AmbientGlow } from '../components/motion/MotionPrimitives';

/**
 * Main application layout foundation supporting responsive sidebar, sticky top bar,
 * optional contextual right rail, persistent player bar, and mobile bottom nav.
 */
export function AppLayout({ sidePanel }: { sidePanel?: ReactNode }) {
  return (
    <div className="relative flex min-h-screen bg-[var(--cadence-bg)] text-[var(--cadence-text)]">
      <AmbientGlow />
      <a
        href="#cadence-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[var(--cadence-z-toast)] focus:rounded-xl focus:bg-[var(--cadence-accent-primary)] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />

        <div className="flex min-w-0 flex-1">
          <main
            id="cadence-main-content"
            className="min-w-0 flex-1 px-4 py-6 pb-40 sm:px-6 lg:px-8 lg:pb-8"
          >
            <Outlet />
          </main>

          {sidePanel && (
            <aside
              aria-label="Contextual panel"
              className="hidden w-80 shrink-0 border-l border-[var(--cadence-divider)] bg-[var(--cadence-bg-elevated)] p-5 xl:block"
            >
              {sidePanel}
            </aside>
          )}
        </div>

        <MiniPlayerSlot />
      </div>

      <MobileNav />
    </div>
  );
}
