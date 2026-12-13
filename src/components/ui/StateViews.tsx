import type { LucideIcon } from 'lucide-react';
import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react';
import { Button } from '../common/Button';
import { MusicLoader } from '../common/MusicLoader';
import { SkeletonCard } from './Skeleton';

export type UiPreviewState = 'ready' | 'loading' | 'empty' | 'error';

export function UiStatePreviewBar({
  value,
  onChange,
}: {
  value: UiPreviewState;
  onChange: (state: UiPreviewState) => void;
}) {
  const options: { id: UiPreviewState; label: string }[] = [
    { id: 'ready', label: 'Sample Data' },
    { id: 'loading', label: 'Loading State' },
    { id: 'empty', label: 'Empty State' },
    { id: 'error', label: 'Error State' },
  ];

  return (
    <div className="inline-flex flex-wrap items-center gap-1 rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] p-1">
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          className={`rounded-xl px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
            value === opt.id
              ? 'border border-[var(--cadence-accent-soft-border)] bg-[var(--cadence-accent-soft)] text-[var(--cadence-text)]'
              : 'border border-transparent text-[var(--cadence-text-muted)] hover:text-[var(--cadence-text)]'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function LoadingGrid({
  count = 3,
  loaderLabel = 'Tuning Cadence...',
}: {
  count?: number;
  loaderLabel?: string;
}) {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading content">
      <div className="flex justify-center">
        <MusicLoader variant="notes" label={loaderLabel} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: count }).map((_, idx) => (
          <SkeletonCard key={idx} />
        ))}
      </div>
    </div>
  );
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon?: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="cadence-surface animate-fade-slide-up flex flex-col items-center justify-center rounded-3xl px-6 py-12 text-center shadow-[var(--cadence-shadow-sm)]">
      <div className="animate-float-slow flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] text-[var(--cadence-accent-primary)]">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>
      <h3 className="mt-4 font-display text-lg font-bold text-[var(--cadence-text)]">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-[var(--cadence-text-muted)]">{description}</p>
      {actionLabel && onAction && (
        <Button variant="secondary" size="sm" className="mt-5" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  description = 'We could not load this content. Please check your connection and try again.',
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start justify-between gap-4 rounded-3xl border border-[var(--cadence-error-border)] bg-[var(--cadence-error-bg)] p-6 sm:flex-row sm:items-center"
    >
      <div className="flex items-start gap-3.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--cadence-error-bg)] text-[var(--cadence-error)]">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h3 className="font-display text-base font-bold text-[var(--cadence-text)]">{title}</h3>
          <p className="mt-1 text-xs leading-relaxed text-[var(--cadence-text-secondary)] sm:text-sm">
            {description}
          </p>
        </div>
      </div>

      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Try Again
        </Button>
      )}
    </div>
  );
}
