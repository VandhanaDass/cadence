import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  variant?: 'default' | 'glass' | 'elevated';
}

export function Card({
  children,
  variant = 'default',
  className,
  ...rest
}: CardProps) {
  const variantClass =
    variant === 'glass'
      ? 'glass-panel'
      : variant === 'elevated'
        ? 'cadence-surface-elevated shadow-[var(--cadence-shadow-card)]'
        : 'cadence-surface shadow-[var(--cadence-shadow-sm)]';

  return (
    <div
      className={cn('rounded-3xl transition-colors duration-150', variantClass, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function InteractiveCard({
  children,
  className,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { children: ReactNode }) {
  return (
    <div
      className={cn(
        'cadence-surface rounded-3xl transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--cadence-accent-soft-border)] hover:shadow-[var(--cadence-shadow-card)]',
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cn('flex flex-col gap-1.5 p-5 sm:p-6', className)}>{children}</div>;
}

export function CardTitle({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <h3 className={cn('font-display text-base font-bold text-[var(--cadence-text)]', className)}>
      {children}
    </h3>
  );
}

export function CardDescription({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <p className={cn('text-xs leading-relaxed text-[var(--cadence-text-muted)]', className)}>{children}</p>;
}

export function CardContent({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cn('px-5 pb-5 sm:px-6 sm:pb-6', className)}>{children}</div>;
}

export function CardFooter({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 border-t border-[var(--cadence-divider)] px-5 py-4 sm:px-6',
        className
      )}
    >
      {children}
    </div>
  );
}
