import { useId } from 'react';
import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  label?: string;
  placeholder?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  options: SelectOption[];
  disabled?: boolean;
  error?: string;
  ariaLabel?: string;
  className?: string;
}

export function Select({
  label,
  placeholder = 'Select an option',
  value,
  defaultValue,
  onValueChange,
  options,
  disabled,
  error,
  ariaLabel,
  className,
}: SelectProps) {
  const id = useId();
  const errorId = error ? `${id}-error` : undefined;

  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-semibold text-[var(--cadence-text-secondary)]"
        >
          {label}
        </label>
      )}
      <SelectPrimitive.Root
        value={value}
        defaultValue={defaultValue}
        onValueChange={onValueChange}
        disabled={disabled}
      >
        <SelectPrimitive.Trigger
          id={id}
          aria-label={ariaLabel ?? label ?? placeholder}
          aria-invalid={error ? true : undefined}
          aria-describedby={errorId}
          className={cn(
            'flex h-11 w-full items-center justify-between gap-2 rounded-xl border bg-[var(--cadence-surface)] px-3.5 text-sm text-[var(--cadence-text)] transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50',
            error
              ? 'border-[var(--cadence-error)]'
              : 'border-[var(--cadence-border-strong)] hover:border-[var(--cadence-accent-soft-border)]'
          )}
        >
          <SelectPrimitive.Value placeholder={placeholder} />
          <SelectPrimitive.Icon asChild>
            <ChevronDown className="h-4 w-4 text-[var(--cadence-text-muted)] shrink-0" />
          </SelectPrimitive.Icon>
        </SelectPrimitive.Trigger>

        <SelectPrimitive.Portal>
          <SelectPrimitive.Content
            position="popper"
            sideOffset={6}
            className="z-[var(--cadence-z-popover)] max-h-64 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-2xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface)] p-1.5 shadow-[var(--cadence-shadow-elevated)] backdrop-blur-xl"
          >
            <SelectPrimitive.Viewport>
              {options.map((opt) => (
                <SelectPrimitive.Item
                  key={opt.value}
                  value={opt.value}
                  disabled={opt.disabled}
                  className="relative flex select-none items-center justify-between rounded-xl px-3 py-2 text-sm text-[var(--cadence-text)] outline-none transition-colors cursor-pointer data-[highlighted]:bg-[var(--cadence-accent-soft)] data-[highlighted]:text-[var(--cadence-accent-primary)] dark:data-[highlighted]:text-white data-[disabled]:opacity-40 data-[disabled]:cursor-not-allowed"
                >
                  <SelectPrimitive.ItemText>{opt.label}</SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator>
                    <Check className="h-4 w-4 text-[var(--cadence-accent-primary)]" />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.Viewport>
          </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
      </SelectPrimitive.Root>
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-[var(--cadence-error)]">
          {error}
        </p>
      )}
    </div>
  );
}
