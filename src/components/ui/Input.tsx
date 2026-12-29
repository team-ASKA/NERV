import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/cn';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: ReactNode;
  leftIcon?: ReactNode;
  /** A control inside the field, at its end. */
  rightSlot?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(({ label, error, hint, leftIcon, rightSlot, className, id, 'aria-describedby': describedBy, ...props }, ref) => {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  return (
    <div className="w-full">
      {label && <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-white/90">{label}</label>}
      <div className="relative">
        {leftIcon && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-calm-faint">{leftIcon}</span>}
        <input
          id={inputId}
          ref={ref}
          className={cn(
            // 16px on phones: anything smaller makes an iPhone zoom in.
            'w-full rounded-lg border bg-input-bg px-3.5 py-2.5 text-[16px] text-white transition-colors sm:text-sm',
            'placeholder:text-calm-faint focus:outline-none disabled:opacity-60',
            leftIcon && 'pl-10',
            rightSlot && 'pr-11',
            error ? 'border-danger focus:border-danger' : 'border-border hover:border-border-strong focus:border-accent',
            className,
          )}
          aria-invalid={Boolean(error)}
          aria-describedby={[describedBy, errorId, hintId].filter(Boolean).join(' ') || undefined}
          {...props}
        />
        {rightSlot && <span className="absolute right-2 top-1/2 -translate-y-1/2">{rightSlot}</span>}
      </div>
      {error ? <p id={errorId} role="alert" className="mt-1.5 text-[13px] text-danger">{error}</p> : hint ? <p id={hintId} className="mt-1.5 text-[13px] text-calm-faint">{hint}</p> : null}
    </div>
  );
});
Input.displayName = 'Input';
