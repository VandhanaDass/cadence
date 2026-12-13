import { cn } from '@/lib/cn';

interface AvatarProps {
  initials: string;
  src?: string | null;
  alt?: string;
  accent?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  online?: boolean;
  auraColor?: string;
  className?: string;
}

const AVATAR_SIZE = {
  xs: 'h-7 w-7 text-[10px]',
  sm: 'h-8 w-8 text-[11px]',
  md: 'h-10 w-10 text-xs',
  lg: 'h-16 w-16 text-lg',
};

export function Avatar({
  initials,
  src,
  alt,
  accent = 'from-violet-500 to-sky-400',
  size = 'md',
  online = false,
  auraColor,
  className,
}: AvatarProps) {
  return (
    <div className={cn('relative inline-flex shrink-0', className)}>
      <div
        className={cn(
          'flex items-center justify-center overflow-hidden rounded-full bg-gradient-to-br font-display font-bold text-white ring-2 ring-[var(--cadence-border-strong)] transition-all duration-300 hover:scale-105 hover:ring-[var(--cadence-accent-primary)]',
          accent,
          AVATAR_SIZE[size]
        )}
        style={
          online && auraColor
            ? {
                boxShadow: `0 0 18px 2px ${auraColor}, 0 0 0 2px ${auraColor}`,
              }
            : undefined
        }
      >
        {src ? (
          <img
            src={src}
            alt={alt ?? initials}
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <span>{initials}</span>
        )}
      </div>
      {online && (
        <span
          aria-label="Online"
          className="absolute bottom-0 right-0 flex h-2.5 w-2.5 items-center justify-center"
        >
          <span className="animate-pulse-ring absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full border-2 border-[var(--cadence-bg)] bg-emerald-400" />
        </span>
      )}
    </div>
  );
}

export interface AvatarGroupItem {
  id: string;
  initials: string;
  name?: string;
  src?: string | null;
  accent?: string;
  online?: boolean;
}

export function AvatarGroup({
  items,
  max = 4,
  size = 'sm',
  className,
}: {
  items: AvatarGroupItem[];
  max?: number;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}) {
  const visible = items.slice(0, max);
  const overflow = Math.max(0, items.length - max);

  return (
    <div className={cn('flex items-center -space-x-2', className)} aria-label="Participants">
      {visible.map((item) => (
        <Avatar
          key={item.id}
          initials={item.initials}
          src={item.src}
          alt={item.name}
          accent={item.accent}
          online={item.online}
          size={size}
          className="ring-2 ring-[var(--cadence-bg)] rounded-full"
        />
      ))}
      {overflow > 0 && (
        <span
          className={cn(
            'inline-flex items-center justify-center rounded-full border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] font-display font-semibold text-[var(--cadence-text-secondary)] ring-2 ring-[var(--cadence-bg)]',
            AVATAR_SIZE[size]
          )}
        >
          +{overflow}
        </span>
      )}
    </div>
  );
}
