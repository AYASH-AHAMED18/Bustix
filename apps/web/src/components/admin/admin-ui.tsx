'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Loader2, MoveHorizontal, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export function AdminPageHeader({
  title,
  description,
  actions,
  backHref,
  eyebrow,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  backHref?: string;
  eyebrow?: string;
}) {
  return (
    <div className="mb-5 flex flex-col gap-4 sm:mb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {backHref ? (
          <Link href={backHref} className="-mt-1 mb-1 inline-flex min-h-[40px] items-center gap-1 text-xs font-bold text-royal-700 hover:underline">
            ← Back
          </Link>
        ) : null}
        {eyebrow ? <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-royal-700">{eyebrow}</p> : null}
        <h1 className="mt-1 break-words font-display text-[26px] font-semibold leading-tight text-ink sm:text-[30px] lg:text-[34px]">{title}</h1>
        {description ? <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink/55">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2 [&_a]:inline-flex [&_a>button]:min-h-[44px]">{actions}</div> : null}
    </div>
  );
}

const TONES = {
  royal: 'bg-royal-50 text-royal-700',
  gold: 'bg-gold-50 text-gold-700',
  green: 'bg-emerald-50 text-emerald-700',
  rose: 'bg-rose-50 text-rose-600',
  brown: 'bg-espresso-50 text-espresso-700',
  sky: 'bg-sky-50 text-sky-700',
} as const;

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'royal',
  trend,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: React.ReactNode;
  tone?: keyof typeof TONES;
  trend?: { value: string; positive?: boolean };
}) {
  return (
    <div className="min-w-0 rounded-2xl border border-espresso-900/[0.08] bg-white p-4 shadow-[0_1px_0_rgba(23,18,33,0.03),0_14px_34px_-24px_rgba(23,18,33,0.3)] sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink/40">{label}</p>
        <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl [&_svg]:h-4 [&_svg]:w-4', TONES[tone])}>
          {icon}
        </span>
      </div>
      <p className="mt-2.5 break-words font-display text-[26px] font-semibold leading-none text-ink sm:text-[32px]">{value}</p>
      <div className="mt-2 flex items-center gap-2">
        {hint ? <p className="text-xs text-ink/45">{hint}</p> : null}
        {trend ? (
          <span className={cn('text-[11px] font-bold', trend.positive ? 'text-emerald-600' : 'text-rose-600')}>{trend.value}</span>
        ) : null}
      </div>
    </div>
  );
}

export function PaginationBar({
  page,
  totalPages,
  total,
  onChange,
  className,
}: {
  page: number;
  totalPages: number;
  total?: number;
  onChange: (page: number) => void;
  className?: string;
}) {
  if (totalPages <= 1) {
    return total !== undefined ? (
      <p className={cn('mt-4 text-xs font-semibold text-ink/40', className)}>
        {total} result{total === 1 ? '' : 's'}
      </p>
    ) : null;
  }
  const pages: number[] = [];
  for (let p = Math.max(1, page - 2); p <= Math.min(totalPages, page + 2); p++) pages.push(p);
  return (
    <div className={cn('mt-5 flex flex-wrap items-center justify-between gap-3', className)}>
      <p className="text-xs font-semibold text-ink/45">
        Page {page} of {totalPages}
        {total !== undefined ? ` · ${total} result${total === 1 ? '' : 's'}` : ''}
      </p>
      <div className="flex items-center gap-1.5">
        <Button variant="outline" size="xs" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          Prev
        </Button>
        {pages[0] > 1 ? <span className="px-1 text-xs text-ink/40">…</span> : null}
        {pages.map((p) => (
          <Button
            key={p}
            size="xs"
            variant={p === page ? 'default' : 'outline'}
            className="w-8 px-0"
            onClick={() => onChange(p)}
          >
            {p}
          </Button>
        ))}
        {pages[pages.length - 1] < totalPages ? <span className="px-1 text-xs text-ink/40">…</span> : null}
        <Button variant="outline" size="xs" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
          Next
        </Button>
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2 p-3 sm:p-4">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-12 animate-pulse rounded-xl bg-espresso-900/[0.05]" />
      ))}
    </div>
  );
}

export function AdminLoading() {
  return (
    <div className="flex items-center justify-center gap-2 rounded-2xl border border-espresso-900/[0.08] bg-white py-16 text-sm font-semibold text-ink/45">
      <Loader2 className="h-4 w-4 animate-spin" /> Loading…
    </div>
  );
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirm',
  variant = 'danger',
  loading,
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  variant?: 'danger' | 'default';
  loading?: boolean;
  onConfirm: () => void;
  children?: React.ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
              <TriangleAlert className="h-4 w-4" />
            </span>
            {title}
          </DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        {children}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button variant={variant} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function FilterBar({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('mb-4 flex flex-col gap-2.5 rounded-2xl border border-espresso-900/[0.08] bg-white p-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:p-3', className)}>
      {children}
    </div>
  );
}

export function TableScroll({ children, className }: { children: React.ReactNode; className?: string }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [overflowing, setOverflowing] = useState(false);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const check = () => setOverflowing(el.scrollWidth > el.clientWidth + 1);
    check();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(check);
    observer.observe(el);
    window.addEventListener('resize', check);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', check);
    };
  }, []);

  return (
    <div className="min-w-0">
      <div className="relative">
        <div ref={scrollRef} className={cn('scrollbar-thin w-full overflow-x-auto overscroll-x-contain', className)}>
          {children}
        </div>
        {overflowing ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-white via-white/70 to-transparent"
          />
        ) : null}
      </div>
      {overflowing ? (
        <p className="flex items-center justify-end gap-1.5 border-t border-espresso-900/[0.06] bg-espresso-50/50 px-4 py-2 text-[11px] font-semibold text-ink/45">
          <MoveHorizontal className="h-3.5 w-3.5" aria-hidden="true" /> Swipe or scroll sideways for more columns
        </p>
      ) : null}
    </div>
  );
}

export function TableShell({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('overflow-hidden rounded-2xl border border-espresso-900/[0.08] bg-white shadow-[0_1px_0_rgba(23,18,33,0.03),0_14px_34px_-24px_rgba(23,18,33,0.3)]', className)}>
      {children}
    </div>
  );
}
