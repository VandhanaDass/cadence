import { cn } from '@/lib/cn';

interface MusicLoaderProps {
  variant?: 'vinyl' | 'cassette' | 'notes';
  label?: string;
  className?: string;
}

/**
 * Custom music-themed loading animations designed in Cadence's Blush/Rose Pink aesthetic.
 */
export function MusicLoader({
  variant = 'vinyl',
  label = 'Loading music...',
  className,
}: MusicLoaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'inline-flex flex-col items-center justify-center gap-2.5 rounded-3xl border border-[var(--cadence-border)] bg-[var(--cadence-surface)] px-6 py-4 shadow-[var(--cadence-shadow-sm)]',
        className
      )}
    >
      {variant === 'vinyl' && (
        <div className="relative flex h-14 w-14 items-center justify-center">
          <span className="animate-pulse-ring absolute inset-0 rounded-full bg-pink-400/25" />
          <svg
            viewBox="0 0 64 64"
            fill="none"
            aria-hidden="true"
            className="animate-spin-vinyl h-14 w-14"
          >
            <circle cx="32" cy="32" r="29" fill="#2A1226" stroke="#EC4899" strokeWidth="2.5" />
            <circle cx="32" cy="32" r="22" stroke="#F472B6" strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="8 6" />
            <circle cx="32" cy="32" r="15" stroke="#F9A8D4" strokeOpacity="0.45" strokeWidth="1.2" />
            <circle cx="32" cy="32" r="10" fill="#EC4899" />
            <circle cx="32" cy="32" r="3.5" fill="#FFF8FB" />
          </svg>
        </div>
      )}

      {variant === 'cassette' && (
        <svg viewBox="0 0 110 70" fill="none" aria-hidden="true" className="h-12 w-20">
          <rect x="4" y="6" width="102" height="58" rx="10" fill="#FFF0F6" stroke="#EC4899" strokeWidth="3" />
          <rect x="16" y="16" width="78" height="26" rx="5" fill="#FFFFFF" stroke="#F9A8D4" strokeWidth="2" />
          <g className="animate-spin-vinyl" style={{ transformOrigin: '34px 29px' }}>
            <circle cx="34" cy="29" r="7" fill="#EC4899" />
            <circle cx="34" cy="29" r="2.5" fill="#FFFFFF" />
          </g>
          <g className="animate-spin-vinyl" style={{ transformOrigin: '76px 29px' }}>
            <circle cx="76" cy="29" r="7" fill="#A855F7" />
            <circle cx="76" cy="29" r="2.5" fill="#FFFFFF" />
          </g>
          <rect x="30" y="50" width="50" height="7" rx="3" fill="#FBCFE8" />
        </svg>
      )}

      {variant === 'notes' && (
        <div className="flex items-end gap-2 py-1" aria-hidden="true">
          <span className="animate-float-note inline-flex h-8 w-8 items-center justify-center rounded-xl bg-pink-100 text-lg text-pink-600 shadow-xs">
            ♪
          </span>
          <span
            className="animate-float-note inline-flex h-9 w-9 items-center justify-center rounded-xl bg-rose-100 text-lg text-rose-500 shadow-xs"
            style={{ animationDelay: '0.25s' }}
          >
            ♫
          </span>
          <span
            className="animate-float-note inline-flex h-8 w-8 items-center justify-center rounded-xl bg-purple-100 text-base text-purple-600 shadow-xs"
            style={{ animationDelay: '0.5s' }}
          >
            ★
          </span>
        </div>
      )}

      <span className="text-xs font-semibold text-[var(--cadence-text-secondary)]">{label}</span>
    </div>
  );
}
