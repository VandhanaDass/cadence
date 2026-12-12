import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X, Radio } from 'lucide-react';
import { Logo } from '../common/Logo';
import { LinkButton } from '../common/Button';
import { ThemeToggle } from '../ui/ThemeToggle';

export function PublicNavbar() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-[var(--cadence-z-nav)] border-b border-[var(--cadence-divider)] bg-[var(--cadence-backdrop-bar)] backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Logo size="md" />

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-7 text-sm font-medium text-[var(--cadence-text-secondary)] md:flex"
        >
          <a href="#features" className="transition-colors hover:text-[var(--cadence-text)]">
            Features
          </a>
          <a href="#rooms-preview" className="transition-colors hover:text-[var(--cadence-text)]">
            Listening Rooms
          </a>
          <a href="#watch-together" className="transition-colors hover:text-[var(--cadence-text)]">
            Watch Parties
          </a>
          <Link to="/discover" className="transition-colors hover:text-[var(--cadence-text)]">
            Explore App
          </Link>
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          <ThemeToggle />
          <LinkButton to="/rooms/join" variant="ghost" size="sm">
            <Radio className="h-4 w-4 text-[var(--cadence-accent-cyan)]" aria-hidden="true" />
            Join with Code
          </LinkButton>
          <LinkButton to="/login" variant="secondary" size="sm">
            Log in
          </LinkButton>
          <LinkButton to="/signup" variant="primary" size="sm">
            Get Started
          </LinkButton>
        </div>

        <div className="flex items-center gap-2 md:hidden">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] text-[var(--cadence-text)] cursor-pointer"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-[var(--cadence-divider)] bg-[var(--cadence-bg-elevated)] px-4 py-4 md:hidden">
          <div className="flex flex-col gap-2 text-sm font-medium text-[var(--cadence-text-secondary)]">
            <a
              href="#features"
              onClick={() => setMobileOpen(false)}
              className="rounded-xl px-3 py-2.5 hover:bg-[var(--cadence-surface-muted)] hover:text-[var(--cadence-text)]"
            >
              Features
            </a>
            <a
              href="#rooms-preview"
              onClick={() => setMobileOpen(false)}
              className="rounded-xl px-3 py-2.5 hover:bg-[var(--cadence-surface-muted)] hover:text-[var(--cadence-text)]"
            >
              Listening Rooms
            </a>
            <a
              href="#watch-together"
              onClick={() => setMobileOpen(false)}
              className="rounded-xl px-3 py-2.5 hover:bg-[var(--cadence-surface-muted)] hover:text-[var(--cadence-text)]"
            >
              Watch Parties
            </a>
            <Link
              to="/discover"
              onClick={() => setMobileOpen(false)}
              className="rounded-xl px-3 py-2.5 hover:bg-[var(--cadence-surface-muted)] hover:text-[var(--cadence-text)]"
            >
              Explore App
            </Link>
            <div className="mt-2 grid grid-cols-2 gap-2 border-t border-[var(--cadence-divider)] pt-3">
              <LinkButton to="/login" variant="secondary" size="md">
                Log in
              </LinkButton>
              <LinkButton to="/signup" variant="primary" size="md">
                Sign up
              </LinkButton>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
