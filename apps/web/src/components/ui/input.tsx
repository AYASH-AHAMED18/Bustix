import * as React from 'react';
import { cn } from '@/lib/utils';

const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => (
    <input
      type={type ?? 'text'}
      className={cn(
        'flex h-11 w-full rounded-xl border border-espresso-900/15 bg-white px-3.5 text-sm text-ink shadow-sm transition placeholder:text-ink/35 focus:border-royal-400 focus:outline-none focus:ring-4 focus:ring-royal-500/10 disabled:cursor-not-allowed disabled:bg-espresso-50 disabled:opacity-70',
        className,
      )}
      ref={ref}
      {...props}
    />
  ),
);
Input.displayName = 'Input';

const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea
      className={cn(
        'flex min-h-[96px] w-full rounded-xl border border-espresso-900/15 bg-white px-3.5 py-2.5 text-sm text-ink shadow-sm transition placeholder:text-ink/35 focus:border-royal-400 focus:outline-none focus:ring-4 focus:ring-royal-500/10 disabled:cursor-not-allowed disabled:opacity-60',
        className,
      )}
      ref={ref}
      {...props}
    />
  ),
);
Textarea.displayName = 'Textarea';

const Label = React.forwardRef<HTMLLabelElement, React.LabelHTMLAttributes<HTMLLabelElement>>(
  ({ className, ...props }, ref) => (
    <label
      ref={ref}
      className={cn('text-[13px] font-semibold leading-none text-ink/80 peer-disabled:cursor-not-allowed peer-disabled:opacity-60', className)}
      {...props}
    />
  ),
);
Label.displayName = 'Label';

const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <div className="relative">
      <select
        ref={ref}
        className={cn(
          'flex h-11 w-full appearance-none rounded-xl border border-espresso-900/15 bg-white px-3.5 pr-9 text-sm text-ink shadow-sm transition focus:border-royal-400 focus:outline-none focus:ring-4 focus:ring-royal-500/10 disabled:cursor-not-allowed disabled:bg-espresso-50 disabled:opacity-70',
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <svg
        aria-hidden
        viewBox="0 0 20 20"
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/45"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      >
        <path d="M5 7.5 10 12.5 15 7.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  ),
);
Select.displayName = 'Select';

interface FieldProps {
  label?: string;
  htmlFor?: string;
  error?: string | null;
  hint?: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}

function Field({ label, htmlFor, error, hint, required, className, children }: FieldProps) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label ? (
        <Label htmlFor={htmlFor}>
          {label}
          {required ? <span className="ml-0.5 text-danger">*</span> : null}
        </Label>
      ) : null}
      {children}
      {error ? <p className="text-xs font-medium text-danger">{error}</p> : null}
      {!error && hint ? <p className="text-xs text-ink/50">{hint}</p> : null}
    </div>
  );
}

export { Input, Textarea, Label, Select, Field };
