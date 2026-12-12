import { cn } from '@/lib/cn';

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'animate-pulse rounded-xl bg-[var(--cadence-surface-muted)]',
        className
      )}
    />
  );
}

export function SkeletonCard() {
  return (
    <div className="cadence-surface rounded-3xl p-5" aria-hidden="true">
      <Skeleton className="h-32 w-full rounded-2xl" />
      <Skeleton className="mt-4 h-4 w-2/3" />
      <Skeleton className="mt-2 h-3 w-1/2" />
      <div className="mt-5 flex justify-between">
        <Skeleton className="h-6 w-20 rounded-full" />
        <Skeleton className="h-6 w-14" />
      </div>
    </div>
  );
}

export function SkeletonRow() {
  return (
    <div
      className="cadence-surface flex items-center gap-3 rounded-2xl p-3"
      aria-hidden="true"
    >
      <Skeleton className="h-11 w-11 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-3.5 w-40 max-w-full" />
        <Skeleton className="h-3 w-28 max-w-full" />
      </div>
      <Skeleton className="h-8 w-16 rounded-xl" />
    </div>
  );
}
