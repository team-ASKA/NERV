import { forwardRef, useId, type SelectHTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(({ label, hint, error, className, id, children, ...props }, ref) => {
  const auto = useId();
  const selectId = id ?? auto;
  return (
    // A long entry must not make it wider than the screen.
    <div className={cn('min-w-0 max-w-full', label && 'w-full')}>
      {label && <label htmlFor={selectId} className="mb-1.5 block text-sm font-medium text-white/90">{label}</label>}
      <select
        id={selectId}
        ref={ref}
        aria-invalid={Boolean(error)}
        aria-describedby={error || hint ? `${selectId}-note` : undefined}
        className={cn(
          'max-w-full rounded-lg border bg-input-bg px-3 text-sm text-white transition-colors focus:outline-none disabled:opacity-50',
          label ? 'h-[42px] w-full' : 'h-10',
          error ? 'border-danger' : 'border-border hover:border-border-strong focus:border-accent',
          className,
        )}
        {...props}
      >
        {children}
      </select>
      {(error || hint) && <p id={`${selectId}-note`} role={error ? 'alert' : undefined} className={cn('mt-1.5 text-xs', error ? 'text-danger' : 'text-calm-faint')}>{error ?? hint}</p>}
    </div>
  );
});
Select.displayName = 'Select';
