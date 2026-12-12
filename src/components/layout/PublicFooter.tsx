import { Link } from 'react-router-dom';
import { Logo } from '../common/Logo';

export function PublicFooter() {
  return (
    <footer className="border-t border-[var(--cadence-divider)] bg-[var(--cadence-bg-elevated)]">
      <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 py-10 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div>
          <Logo size="sm" showTagline />
          <p className="mt-3 max-w-md text-xs leading-relaxed text-[var(--cadence-text-muted)]">
            An original social audio &amp; synchronized watch-party experience built with React,
            TypeScript, Tailwind CSS, and Supabase Realtime.
          </p>
        </div>

        <div className="flex flex-wrap gap-x-8 gap-y-3 text-xs font-medium text-[var(--cadence-text-muted)]">
          <Link to="/discover" className="transition-colors hover:text-[var(--cadence-text)]">
            Discover
          </Link>
          <Link to="/rooms/create" className="transition-colors hover:text-[var(--cadence-text)]">
            Create Room
          </Link>
          <Link to="/rooms/join" className="transition-colors hover:text-[var(--cadence-text)]">
            Join Room
          </Link>
          <Link to="/watch" className="transition-colors hover:text-[var(--cadence-text)]">
            Watch Party
          </Link>
          <Link to="/login" className="transition-colors hover:text-[var(--cadence-text)]">
            Log in
          </Link>
          <Link to="/signup" className="transition-colors hover:text-[var(--cadence-text)]">
            Sign up
          </Link>
        </div>
      </div>
    </footer>
  );
}
