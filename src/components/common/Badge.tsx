import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type BadgeVariant = 'violet' | 'cyan' | 'emerald' | 'slate' | 'amber' | 'rose';

interface BadgeProps {
  children: ReactNode;
  variant?: BadgeVariant;
  className?: string;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  violet:
    'border-[var(--cadence-accent-soft-border)] bg-[var(--cadence-accent-soft)] text-[var(--cadence-accent-primary)] dark:text-violet-200',
  cyan:
    'border-[var(--cadence-info-border)] bg-[var(--cadence-info-bg)] text-[var(--cadence-info)] dark:text-sky-200',
  emerald:
    'border-[var(--cadence-success-border)] bg-[var(--cadence-success-bg)] text-[var(--cadence-success)] dark:text-emerald-200',
  slate:
    'border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] text-[var(--cadence-text-secondary)]',
  amber:
    'border-[var(--cadence-warning-border)] bg-[var(--cadence-warning-bg)] text-[var(--cadence-warning)] dark:text-amber-200',
  rose:
    'border-[var(--cadence-error-border)] bg-[var(--cadence-error-bg)] text-[var(--cadence-error)] dark:text-rose-200',
};

export function Badge({ children, variant = 'violet', className = '' }: BadgeProps) {
  const displayClass = /\bhidden\b/.test(className) ? '' : 'inline-flex';
  return (
    <span
      className={cn(
        displayClass,
        'items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium tracking-wide',
        VARIANT_CLASSES[variant],
        className
      )}
    >
      {children}
    </span>
  );
}

export type StatusTone = 'live' | 'online' | 'syncing' | 'offline' | 'error';

const STATUS_STYLE: Record<StatusTone, { dot: string; label: string; badge: BadgeVariant }> = {
  live: { dot: 'bg-rose-500 animate-pulse', label: 'Live', badge: 'rose' },
  online: { dot: 'bg-emerald-400', label: 'Online', badge: 'emerald' },
  syncing: { dot: 'bg-sky-400 animate-pulse', label: 'Synced', badge: 'cyan' },
  offline: { dot: 'bg-slate-400', label: 'Offline', badge: 'slate' },
  error: { dot: 'bg-amber-400', label: 'Attention', badge: 'amber' },
};

export function StatusIndicator({
  status,
  label,
  className,
}: {
  status: StatusTone;
  label?: string;
  className?: string;
}) {
  const meta = STATUS_STYLE[status];
  return (
    <Badge variant={meta.badge} className={className}>
      <span className={cn('h-2 w-2 rounded-full', meta.dot)} aria-hidden="true" />
      <span>{label ?? meta.label}</span>
    </Badge>
  );
}
