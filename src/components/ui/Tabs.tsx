import * as TabsPrimitive from '@radix-ui/react-tabs';
import type { ComponentPropsWithoutRef } from 'react';
import { cn } from '@/lib/cn';

export const Tabs = TabsPrimitive.Root;

export function TabsList({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn(
        'inline-flex flex-wrap items-center gap-1 rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] p-1',
        className
      )}
      {...props}
    />
  );
}

export function TabsTrigger({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-[var(--cadence-text-muted)] transition-all cursor-pointer select-none hover:text-[var(--cadence-text)] data-[state=active]:bg-[var(--cadence-surface)] data-[state=active]:text-[var(--cadence-text)] data-[state=active]:shadow-[var(--cadence-shadow-sm)] data-[state=active]:border data-[state=active]:border-[var(--cadence-border)] disabled:opacity-45 disabled:cursor-not-allowed',
        className
      )}
      {...props}
    />
  );
}

export function TabsContent({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      className={cn('mt-4 focus-visible:outline-none', className)}
      {...props}
    />
  );
}
