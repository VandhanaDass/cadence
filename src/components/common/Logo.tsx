import { Link } from 'react-router-dom';

interface LogoProps {
  to?: string;
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  tone?: 'auto' | 'light';
}

export function Logo({ to = '/', size = 'md', showTagline = false, tone = 'auto' }: LogoProps) {
  const iconSize = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-11 w-11' : 'h-9 w-9';
  const textSize = size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-2xl' : 'text-xl';

  return (
    <Link to={to} className="inline-flex items-center gap-3 group focus:outline-none">
      <span
        className={`relative flex items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 via-indigo-600 to-sky-500 p-[1px] shadow-lg shadow-violet-600/25 transition-transform duration-300 group-hover:scale-105 ${iconSize}`}
      >
        <span className="flex h-full w-full items-center justify-center rounded-[11px] bg-[#090d1c]">
          <svg
            viewBox="0 0 28 28"
            className="h-5 w-5"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="cadenceWave" x1="2" y1="4" x2="26" y2="24" gradientUnits="userSpaceOnUse">
                <stop stopColor="#A78BFA" />
                <stop offset="0.55" stopColor="#6366F1" />
                <stop offset="1" stopColor="#38BDF8" />
              </linearGradient>
            </defs>
            <rect x="3" y="10" width="3.2" height="8" rx="1.6" fill="url(#cadenceWave)" />
            <rect x="8.5" y="5" width="3.2" height="18" rx="1.6" fill="url(#cadenceWave)" />
            <rect x="14" y="8" width="3.2" height="12" rx="1.6" fill="url(#cadenceWave)" />
            <rect x="19.5" y="4" width="3.2" height="20" rx="1.6" fill="url(#cadenceWave)" />
          </svg>
        </span>
      </span>
      <span className="flex flex-col leading-none">
        <span
          className={`font-display font-bold tracking-tight ${
            tone === 'light' ? 'text-white' : 'text-[var(--cadence-text)]'
          } ${textSize}`}
        >
          Cadence
        </span>
        {showTagline && (
          <span
            className={`mt-1 text-[11px] font-medium tracking-wide ${
              tone === 'light' ? 'text-slate-300' : 'text-[var(--cadence-text-muted)]'
            }`}
          >
            Listen. Watch. Connect.
          </span>
        )}
      </span>
    </Link>
  );
}
