import Link from 'next/link';
import { cn } from '@/lib/utils';

export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'relative inline-flex h-9 w-9 items-center justify-center rounded-xl bg-royal-gradient text-white shadow-[0_8px_20px_-8px_rgba(46,21,72,0.8)]',
        className,
      )}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5">
        <path
          d="M4.5 16.5V8.2c0-.7.5-1.2 1.2-1.2h12.6c.7 0 1.2.5 1.2 1.2v8.3c0 .6-.5 1-1 1h-.7v1.3a1 1 0 0 1-2 0v-1.3H7.7v1.3a1 1 0 0 1-2 0v-1.3h-.7c-.5 0-1-.4-1-1Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M4.5 11.4h15" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="8" cy="13.8" r="1" fill="currentColor" />
        <circle cx="16" cy="13.8" r="1" fill="currentColor" />
        <path d="M9.5 10.2h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </span>
  );
}

export function Logo({ variant = 'light', className }: { variant?: 'light' | 'dark'; className?: string }) {
  return (
    <Link href="/" className={cn('group inline-flex items-center gap-2.5', className)} aria-label="Bustix home">
      <LogoMark className="transition-transform duration-300 group-hover:-rotate-6" />
      <span className="flex flex-col leading-none">
        <span
          className={cn(
            'font-display text-[22px] font-bold tracking-tight',
            variant === 'light' ? 'text-ink' : 'text-white',
          )}
        >
          Bustix
        </span>
        <span
          className={cn(
            'mt-0.5 text-[9.5px] font-bold uppercase tracking-[0.28em]',
            variant === 'light' ? 'text-royal-700/70' : 'text-white/55',
          )}
        >
          Sri Lanka
        </span>
      </span>
    </Link>
  );
}
