import { useId } from 'react';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import { cn } from '@/lib/cn';

export interface SwitchProps {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  label?: string;
  description?: string;
  ariaLabel?: string;
  className?: string;
}

export function Switch({
  checked,
  defaultChecked,
  onCheckedChange,
  disabled,
  label,
  description,
  ariaLabel,
  className,
}: SwitchProps) {
  const id = useId();

  const control = (
    <SwitchPrimitive.Root
      id={id}
      checked={checked}
      defaultChecked={defaultChecked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      aria-label={ariaLabel ?? label}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-muted)] transition-colors data-[state=checked]:border-[var(--cadence-accent-primary)] data-[state=checked]:bg-[var(--cadence-accent-primary)] disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
    >
      <SwitchPrimitive.Thumb className="pointer-events-none block h-5 w-5 translate-x-0.5 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-5" />
    </SwitchPrimitive.Root>
  );

  if (!label) {
    return control;
  }

  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <label
          htmlFor={id}
          className="block cursor-pointer text-sm font-medium text-[var(--cadence-text)]"
        >
          {label}
        </label>
        {description && (
          <p className="mt-0.5 text-xs text-[var(--cadence-text-muted)]">{description}</p>
        )}
      </div>
      {control}
    </div>
  );
}
