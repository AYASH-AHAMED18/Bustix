'use client';

import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export type GenderValue = 'MALE' | 'FEMALE';

const OPTIONS: { value: GenderValue; label: string }[] = [
  { value: 'MALE', label: 'Male' },
  { value: 'FEMALE', label: 'Female' },
];

export function GenderSelect({
  value,
  onChange,
  error,
  name,
  ariaLabel = 'Gender',
  className,
}: {
  value: string;
  onChange: (value: GenderValue) => void;
  error?: string | null;
  name?: string;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <div role="radiogroup" aria-label={ariaLabel} className="grid grid-cols-2 gap-2.5">
        {OPTIONS.map((opt) => {
          const selected = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={selected}
              name={name}
              onClick={() => onChange(opt.value)}
              className={cn(
                'flex h-11 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-bold transition focus:outline-none focus:ring-4 focus:ring-royal-500/15',
                selected
                  ? 'border-royal-700 bg-royal-700 text-white shadow-sm'
                  : 'border-espresso-900/15 bg-white text-ink/65 hover:border-royal-400 hover:text-royal-800',
                error && !selected ? 'border-danger/50' : '',
              )}
            >
              <span
                className={cn(
                  'flex h-4 w-4 items-center justify-center rounded-full border transition',
                  selected ? 'border-white/70 bg-white/20' : 'border-espresso-900/20 bg-transparent',
                )}
              >
                {selected ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
              </span>
              {opt.label}
            </button>
          );
        })}
      </div>
      {error ? <p className="mt-1.5 text-xs font-medium text-danger">{error}</p> : null}
    </div>
  );
}
