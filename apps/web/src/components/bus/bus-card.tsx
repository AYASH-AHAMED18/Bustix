import Link from 'next/link';
import { ArrowRight, Armchair, Star, Users } from 'lucide-react';
import type { BusDto } from '@bustix/shared-types';
import { AmenityIcon, BusTypeBadge, busVisualClass } from '@/components/bus/bus-bits';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

function BusIllustration({ busType }: { busType: BusDto['busType'] }) {
  return (
    <div className={cn('relative flex h-36 items-end justify-center overflow-hidden bg-gradient-to-br', busVisualClass(busType))}>
      <div className="absolute inset-0 bg-[radial-gradient(240px_120px_at_75%_10%,rgba(255,255,255,0.22),transparent_70%)]" />
      <div className="absolute left-6 top-4 flex gap-1.5">
        <span className="h-1.5 w-8 rounded-full bg-white/30" />
        <span className="h-1.5 w-4 rounded-full bg-white/20" />
      </div>
      <svg viewBox="0 0 340 110" className="relative z-10 w-[88%] drop-shadow-[0_18px_20px_rgba(0,0,0,0.35)]" fill="none" aria-hidden>
        <path d="M28 82V40c0-8 6-14 14-14h196c14 0 26 4 40 14l26 19c6 4 10 9 10 15v8c0 4-3 7-7 7h-9a15 15 0 0 0-30 0H80a15 15 0 0 0-30 0h-15c-4 0-7-3-7-7Z" fill="rgba(255,255,255,0.94)" />
        <path d="M50 34h168c10 0 20 3 30 10h-198v-10Z" fill="#2e1548" opacity="0.85" />
        <path d="M58 42h148v22H58z" fill="#1c0c2e" opacity="0.55" />
        <path d="M216 42h38l22 17h-60V42Z" fill="#1c0c2e" opacity="0.55" />
        <rect x="64" y="47" width="26" height="12" rx="3" fill="rgba(217,164,65,0.8)" />
        <rect x="96" y="47" width="26" height="12" rx="3" fill="rgba(217,164,65,0.55)" />
        <rect x="128" y="47" width="26" height="12" rx="3" fill="rgba(217,164,65,0.55)" />
        <rect x="160" y="47" width="26" height="12" rx="3" fill="rgba(217,164,65,0.55)" />
        <circle cx="65" cy="86" r="13" fill="#24140f" />
        <circle cx="65" cy="86" r="5.5" fill="#c29268" />
        <circle cx="250" cy="86" r="13" fill="#24140f" />
        <circle cx="250" cy="86" r="5.5" fill="#c29268" />
        <rect x="28" y="70" width="16" height="6" rx="3" fill="#e3ae35" />
        <rect x="286" y="68" width="14" height="6" rx="3" fill="#d43d51" />
      </svg>
    </div>
  );
}

export function BusCard({ bus, href }: { bus: BusDto; href?: string }) {
  const amenities = (bus.amenities ?? []).slice(0, 4);
  const extra = (bus.amenities?.length ?? 0) - amenities.length;
  return (
    <Link
      href={href ?? `/bus-details/${bus.id}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-espresso-900/10 bg-white shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-royal-200 hover:shadow-lift"
    >
      <BusIllustration busType={bus.busType} />
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-[17px] font-bold tracking-tight text-ink">{bus.name}</h3>
            <p className="mt-0.5 text-xs font-medium text-ink/50">{bus.operatorName}</p>
          </div>
          <BusTypeBadge busType={bus.busType} />
        </div>
        <div className="mt-4 flex flex-wrap gap-1.5">
          {amenities.map((a) => (
            <span
              key={a.id}
              className="inline-flex items-center gap-1.5 rounded-lg bg-espresso-50 px-2 py-1 text-[11px] font-semibold text-espresso-800"
            >
              <AmenityIcon name={a.name} icon={a.icon} className="h-3.5 w-3.5 text-espresso-600" />
              {a.name}
            </span>
          ))}
          {extra > 0 ? (
            <span className="inline-flex items-center rounded-lg bg-espresso-50 px-2 py-1 text-[11px] font-semibold text-espresso-700">
              +{extra}
            </span>
          ) : null}
        </div>
        <div className="mt-5 flex items-center justify-between border-t border-dashed border-espresso-900/10 pt-4">
          <div className="flex items-center gap-3 text-xs font-semibold text-ink/55">
            <span className="inline-flex items-center gap-1.5">
              <Armchair className="h-3.5 w-3.5 text-royal-600" /> {bus.totalSeats} seats
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-espresso-600" /> {bus.seatingTemplate === 'LUXURY_2_1' ? '2+1' : '2+2'}
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-[13px] font-bold text-royal-700 transition group-hover:gap-2">
            Explore <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>
    </Link>
  );
}

export function BusCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border border-espresso-900/10 bg-white shadow-card">
      <div className="h-36 animate-pulse bg-espresso-900/[0.06]" />
      <div className="space-y-3 p-5">
        <div className="h-4 w-2/3 animate-pulse rounded bg-espresso-900/[0.07]" />
        <div className="h-3 w-1/3 animate-pulse rounded bg-espresso-900/[0.05]" />
        <div className="flex gap-2">
          <div className="h-6 w-20 animate-pulse rounded-lg bg-espresso-900/[0.05]" />
          <div className="h-6 w-16 animate-pulse rounded-lg bg-espresso-900/[0.05]" />
        </div>
      </div>
    </div>
  );
}

export function RatingPill({ rating = 4.9 }: { rating?: number }) {
  return (
    <Badge tone="gold" className="normal-case tracking-normal">
      <Star className="h-3 w-3 fill-current" /> {rating.toFixed(1)} traveller rating
    </Badge>
  );
}
