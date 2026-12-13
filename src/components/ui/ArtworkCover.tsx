import { useState } from 'react';
import { Disc3 } from 'lucide-react';
import { cn } from '@/lib/cn';

interface ArtworkCoverProps {
  from: string;
  to: string;
  src?: string | null;
  label?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  spinning?: boolean;
  zoomOnHover?: boolean;
  className?: string;
}

const SIZE_MAP = {
  xs: 'h-10 w-10 rounded-xl',
  sm: 'h-12 w-12 rounded-xl',
  md: 'h-16 w-16 rounded-2xl',
  lg: 'h-36 w-full rounded-2xl',
  xl: 'h-56 w-56 sm:h-64 sm:w-64 rounded-3xl',
};

export function ArtworkCover({
  from,
  to,
  src,
  label,
  size = 'md',
  spinning = false,
  zoomOnHover = false,
  className = '',
}: ArtworkCoverProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const iconSize =
    size === 'xs' || size === 'sm'
      ? 'h-5 w-5'
      : size === 'md'
        ? 'h-6 w-6'
        : size === 'lg'
          ? 'h-10 w-10'
          : 'h-16 w-16';

  const showImage = Boolean(src && failedSrc !== src);

  return (
    <div
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden border border-[var(--cadence-border-strong)] shadow-inner transition-transform duration-300',
        SIZE_MAP[size],
        spinning && 'ring-4 ring-pink-400/25',
        className
      )}
      style={{
        background: `linear-gradient(135deg, ${from} 0%, ${to} 100%)`,
      }}
      aria-label={label ?? 'Track artwork'}
    >
      {showImage ? (
        <img
          src={src!}
          alt={label ?? 'Album artwork'}
          loading="lazy"
          decoding="async"
          onError={() => setFailedSrc(src ?? null)}
          className={cn(
            'h-full w-full object-cover transition-transform duration-300',
            zoomOnHover && 'group-hover:scale-105',
            spinning && 'animate-spin-vinyl rounded-full'
          )}
        />
      ) : (
        <>
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_25%_20%,rgba(255,255,255,0.32),transparent_55%)]" />
          <div className="pointer-events-none absolute -bottom-4 -right-4 h-16 w-16 rounded-full bg-pink-950/15 blur-md" />
          <Disc3
            className={cn(
              'relative z-10 text-white/95 transition-transform duration-300',
              iconSize,
              zoomOnHover && 'group-hover:scale-110',
              spinning && 'animate-spin-vinyl'
            )}
            aria-hidden="true"
          />
        </>
      )}
    </div>
  );
}
