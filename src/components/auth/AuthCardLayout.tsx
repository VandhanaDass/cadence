import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Info } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { EqualizerBars } from '@/components/common/EqualizerBars';
import { Logo } from '@/components/common/Logo';
import { PageTransition } from '@/components/motion/MotionPrimitives';
import { useAuth } from '@/context/AuthContext';

interface AuthCardLayoutProps {
  badge: string;
  badgeVariant?: 'violet' | 'cyan' | 'emerald' | 'amber';
  title: string;
  subtitle: string;
  asideHeading: string;
  asideCopy: string;
  asideBullets?: string[];
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthCardLayout({
  badge,
  badgeVariant = 'violet',
  title,
  subtitle,
  asideHeading,
  asideCopy,
  asideBullets = [],
  children,
  footer,
}: AuthCardLayoutProps) {
  const { authStatus, isDemoMode, configError } = useAuth();

  return (
    <PageTransition className="relative mx-auto flex min-h-[calc(100vh-10rem)] max-w-6xl items-center justify-center px-4 py-10 sm:px-6">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-8 -z-10 h-72 w-72 -translate-x-1/2 rounded-full bg-pink-500/20 blur-[110px]"
      />

      <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface)] shadow-[var(--cadence-shadow-elevated)] md:grid-cols-12">
        {/* Left Expressive Brand Showcase */}
        <div
          style={{
            background:
              'linear-gradient(155deg, rgba(225,29,116,0.94) 0%, rgba(168,85,247,0.94) 55%, rgba(236,72,153,0.92) 100%)',
          }}
          className="hidden flex-col justify-between p-8 text-white md:col-span-5 md:flex border-r border-white/15"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <Logo size="md" tone="light" />
              <EqualizerBars active />
            </div>

            <h2 className="mt-8 font-display text-2xl font-bold leading-snug text-white">
              {asideHeading}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-200">{asideCopy}</p>

            {asideBullets.length > 0 && (
              <ul className="mt-6 space-y-2.5 text-xs text-slate-200">
                {asideBullets.map((item) => (
                  <li key={item} className="flex items-center gap-2.5">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-300" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-2xl border border-white/20 bg-black/20 p-4 text-xs text-pink-50 backdrop-blur-md">
            <p className="font-semibold text-white">
              {authStatus === 'unconfigured'
                ? isDemoMode
                  ? 'Local Demo Mode (No Supabase Env)'
                  : 'Production Supabase Config Missing'
                : 'Supabase Auth & RLS Protected'}
            </p>
            <p className="mt-1 text-pink-100 leading-relaxed">
              {authStatus === 'unconfigured'
                ? isDemoMode
                  ? 'Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env to enable real signup, login, and password reset.'
                  : configError
                : 'Credentials are managed strictly by Supabase Auth with row-level database security.'}
            </p>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="p-6 sm:p-10 md:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant={badgeVariant}>{badge}</Badge>
            <Link
              to={isDemoMode ? '/home' : '/discover'}
              className="text-xs font-semibold text-[var(--cadence-accent-primary)] hover:underline"
            >
              {isDemoMode ? 'Explore Demo App' : 'Browse Public Discovery'} &rarr;
            </Link>
          </div>

          {authStatus === 'unconfigured' && !isDemoMode && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-2xl border border-[var(--cadence-error-border)] bg-[var(--cadence-error-bg)] p-3.5 text-xs text-[var(--cadence-text)]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--cadence-error)]" aria-hidden="true" />
              <span>
                {configError ??
                  'Supabase production credentials are missing. Real authentication is unavailable until VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are configured.'}
              </span>
            </div>
          )}

          {authStatus === 'unconfigured' && isDemoMode && (
            <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-[var(--cadence-accent-soft-border)] bg-[var(--cadence-accent-soft)] p-3 text-xs text-[var(--cadence-text-secondary)]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--cadence-accent-primary)]" aria-hidden="true" />
              <span>
                Local Demo Mode is active without Supabase <code>.env</code> credentials. Account
                registration, login, and reset emails require configuring{' '}
                <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>.
              </span>
            </div>
          )}

          <h1 className="mt-4 font-display text-2xl font-bold text-[var(--cadence-text)] sm:text-3xl">
            {title}
          </h1>
          <p className="mt-1.5 text-sm text-[var(--cadence-text-muted)]">{subtitle}</p>

          {authStatus === 'unconfigured' && (
            <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-[var(--cadence-warning-border)] bg-[var(--cadence-warning-bg)] p-3.5 text-xs text-[var(--cadence-text)]">
              <Info className="h-4 w-4 shrink-0 text-[var(--cadence-warning)] mt-0.5" aria-hidden="true" />
              <span>
                Supabase credentials are not configured yet (<code>.env</code>). Live signup,
                login, and email recovery require <code>VITE_SUPABASE_URL</code> and{' '}
                <code>VITE_SUPABASE_ANON_KEY</code>. You can preview the Onboarding flow or explore
                Demo Mode via <strong>Explore App</strong>.
              </span>
            </div>
          )}

          <div className="mt-6">{children}</div>

          {footer && <div className="mt-6 text-center text-xs text-[var(--cadence-text-muted)]">{footer}</div>}
        </div>
      </div>
    </PageTransition>
  );
}
