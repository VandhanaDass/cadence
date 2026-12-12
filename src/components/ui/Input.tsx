import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from '@/lib/cn';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  leftIcon?: ReactNode;
  rightSlot?: ReactNode;
  wrapperClassName?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    label,
    hint,
    error,
    leftIcon,
    rightSlot,
    wrapperClassName,
    className,
    id: providedId,
    ...rest
  },
  ref
) {
  const autoId = useId();
  const id = providedId ?? autoId;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={cn('space-y-1.5', wrapperClassName)}>
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-semibold text-[var(--cadence-text-secondary)]"
        >
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        {leftIcon && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 text-[var(--cadence-text-muted)]"
          >
            {leftIcon}
          </span>
        )}
        <input
          ref={ref}
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            'h-11 w-full rounded-xl border bg-[var(--cadence-surface)] px-3.5 text-sm text-[var(--cadence-text)] placeholder:text-[var(--cadence-text-muted)] transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50',
            error
              ? 'border-[var(--cadence-error)] focus:border-[var(--cadence-error)]'
              : 'border-[var(--cadence-border-strong)] focus:border-[var(--cadence-accent-primary)]',
            leftIcon && 'pl-10',
            rightSlot && 'pr-11',
            className
          )}
          {...rest}
        />
        {rightSlot && <div className="absolute right-2 flex items-center">{rightSlot}</div>}
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-[var(--cadence-error)]">
          {error}
        </p>
      )}
      {!error && hint && (
        <p id={hintId} className="text-xs text-[var(--cadence-text-muted)]">
          {hint}
        </p>
      )}
    </div>
  );
});

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
  wrapperClassName?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, hint, error, wrapperClassName, className, id: providedId, rows = 3, ...rest },
  ref
) {
  const autoId = useId();
  const id = providedId ?? autoId;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={cn('space-y-1.5', wrapperClassName)}>
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-semibold text-[var(--cadence-text-secondary)]"
        >
          {label}
        </label>
      )}
      <textarea
        ref={ref}
        id={id}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          'w-full rounded-xl border bg-[var(--cadence-surface)] px-3.5 py-2.5 text-sm text-[var(--cadence-text)] placeholder:text-[var(--cadence-text-muted)] transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50',
          error
            ? 'border-[var(--cadence-error)] focus:border-[var(--cadence-error)]'
            : 'border-[var(--cadence-border-strong)] focus:border-[var(--cadence-accent-primary)]',
          className
        )}
        {...rest}
      />
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-[var(--cadence-error)]">
          {error}
        </p>
      )}
      {!error && hint && (
        <p id={hintId} className="text-xs text-[var(--cadence-text-muted)]">
          {hint}
        </p>
      )}
    </div>
  );
});
