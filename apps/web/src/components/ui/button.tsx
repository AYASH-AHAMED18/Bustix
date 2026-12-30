'use client';

import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal-500 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-55 active:scale-[0.985] [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-royal-700 text-white shadow-[0_10px_24px_-12px_rgba(86,43,127,0.8)] hover:bg-royal-800',
        secondary: 'bg-espresso-100 text-espresso-900 hover:bg-espresso-200',
        outline: 'border border-espresso-900/15 bg-white text-ink hover:border-royal-300 hover:bg-royal-50 hover:text-royal-800',
        ghost: 'text-ink/75 hover:bg-espresso-900/[0.06] hover:text-ink',
        espresso: 'bg-espresso-800 text-white shadow-[0_10px_24px_-12px_rgba(86,52,38,0.8)] hover:bg-espresso-900',
        gold: 'bg-gold-400 text-espresso-950 shadow-[0_10px_24px_-12px_rgba(217,164,65,0.9)] hover:bg-gold-300',
        danger: 'bg-danger text-white hover:brightness-95',
        success: 'bg-success text-white hover:brightness-95',
        link: 'h-auto rounded-none p-0 text-royal-700 underline-offset-4 hover:underline',
        subtle: 'bg-royal-50 text-royal-800 hover:bg-royal-100',
      },
      size: {
        default: 'h-11 px-5',
        sm: 'h-10 rounded-lg px-3.5 text-[13px]',
        xs: 'h-9 rounded-lg px-3 text-xs',
        lg: 'h-[3.25rem] rounded-2xl px-6 text-[15px] sm:px-7',
        icon: 'h-11 w-11 rounded-xl',
        'icon-sm': 'h-9 w-9 rounded-lg',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, children, disabled, type, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    if (asChild) {
      return (
        <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props}>
          {children}
        </Comp>
      );
    }
    return (
      <button
        type={type ?? 'button'}
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={disabled || loading}
        {...props}
      >
        {loading ? <Loader2 className="animate-spin" aria-hidden /> : null}
        {children}
      </button>
    );
  },
);
Button.displayName = 'Button';

export { Button, buttonVariants };
