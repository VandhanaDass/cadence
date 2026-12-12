import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  actionTo?: string;
}

export function SectionHeader({
  title,
  subtitle,
  actionLabel,
  actionTo,
}: SectionHeaderProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="font-display text-xl font-bold tracking-tight text-[var(--cadence-text)] sm:text-2xl">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-1 text-xs text-[var(--cadence-text-muted)] sm:text-sm">{subtitle}</p>
        )}
      </div>
      {actionLabel && actionTo && (
        <Link
          to={actionTo}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--cadence-accent-primary)] transition-colors hover:underline"
        >
          {actionLabel}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
