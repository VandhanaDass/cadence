import { Outlet } from 'react-router-dom';
import { PublicNavbar } from '../components/layout/PublicNavbar';
import { PublicFooter } from '../components/layout/PublicFooter';
import { AmbientGlow } from '../components/motion/MotionPrimitives';

export function PublicLayout() {
  return (
    <div className="relative flex min-h-screen flex-col bg-[var(--cadence-bg)] text-[var(--cadence-text)]">
      <AmbientGlow />
      <PublicNavbar />
      <main className="flex-1">
        <Outlet />
      </main>
      <PublicFooter />
    </div>
  );
}
