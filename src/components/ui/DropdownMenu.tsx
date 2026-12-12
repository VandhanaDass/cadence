import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu';
import type { ComponentPropsWithoutRef } from 'react';
import { cn } from '@/lib/cn';

export const DropdownMenu = DropdownMenuPrimitive.Root;
export const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger;

export function DropdownMenuContent({
  className,
  sideOffset = 6,
  ...props
}: ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Content>) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        sideOffset={sideOffset}
        className={cn(
          'z-[var(--cadence-z-popover)] min-w-[12rem] overflow-hidden rounded-2xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface)] p-1.5 text-[var(--cadence-text)] shadow-[var(--cadence-shadow-elevated)] backdrop-blur-xl',
          className
        )}
        {...props}
      />
    </DropdownMenuPrimitive.Portal>
  );
}

export function DropdownMenuItem({
  className,
  destructive = false,
  ...props
}: ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Item> & {
  destructive?: boolean;
}) {
  return (
    <DropdownMenuPrimitive.Item
      className={cn(
        'relative flex select-none items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium outline-none transition-colors cursor-pointer data-[disabled]:opacity-40 data-[disabled]:cursor-not-allowed',
        destructive
          ? 'text-[var(--cadence-error)] data-[highlighted]:bg-[var(--cadence-error-bg)]'
          : 'text-[var(--cadence-text-secondary)] data-[highlighted]:bg-[var(--cadence-accent-soft)] data-[highlighted]:text-[var(--cadence-accent-primary)] dark:data-[highlighted]:text-white',
        className
      )}
      {...props}
    />
  );
}

export function DropdownMenuSeparator({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Separator>) {
  return (
    <DropdownMenuPrimitive.Separator
      className={cn('my-1 h-px bg-[var(--cadence-divider)]', className)}
      {...props}
    />
  );
}

export function DropdownMenuLabel({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Label>) {
  return (
    <DropdownMenuPrimitive.Label
      className={cn(
        'px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--cadence-text-muted)]',
        className
      )}
      {...props}
    />
  );
}
