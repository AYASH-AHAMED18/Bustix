'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Armchair,
  BusFront,
  CalendarDays,
  Clock,
  Filter,
  MapPin,
  SearchX,
  SlidersHorizontal,
  Star,
  Users,
  X,
} from 'lucide-react';
import type { BusType, RouteDto, ScheduleDto, SearchResultDto } from '@bustix/shared-types';
import { api } from '@/lib/api';
import {
  BUS_TYPE_LABELS,
  BUS_TYPE_ORDER,
  addDaysToDateString,
  cn,
  colomboDateString,
  formatDate,
  formatDuration,
  formatLKR,
  formatTime,
} from '@/lib/utils';
import { SearchForm } from '@/components/search/search-form';
import { AmenityIcon, BusTypeBadge } from '@/components/bus/bus-bits';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox, Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/controls';
import { EmptyState } from '@/components/ui/feedback';
import { Skeleton } from '@/components/ui/skeleton';

export interface BusesExplorerProps {
  params: { from: string; to: string; date: string; passengers: number };
  initialResults: SearchResultDto[];
}

type SortKey = 'departure' | 'price' | 'duration' | 'availability';

const TIME_SLOTS: { id: string; label: string; sub: string; from: number; to: number }[] = [
  { id: 'early', label: 'Early morning', sub: '12am – 9am', from: 0, to: 9 },
  { id: 'morning', label: 'Morning', sub: '9am – 12pm', from: 9, to: 12 },
  { id: 'afternoon', label: 'Afternoon', sub: '12pm – 5pm', from: 12, to: 17 },
  { id: 'evening', label: 'Evening', sub: '5pm – 12am', from: 17, to: 24 },
];

function colomboHour(iso: string) {
  const h = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', hour: '2-digit', hour12: false }).format(new Date(iso));
  return parseInt(h, 10) % 24;
}

function ScheduleCard({ item, passengers }: { item: SearchResultDto; passengers: number }) {
  const s = item.schedule;
  const bus = s.bus;
  const route = s.route;
  const lowSeats = item.availableSeats <= 5;
  return (
    <article className="group overflow-hidden rounded-2xl border border-espresso-900/10 bg-white shadow-card transition-all duration-300 hover:border-royal-200 hover:shadow-lift">
      <div className="flex flex-col gap-4 p-4 xs:p-5 sm:gap-5 sm:p-6 lg:flex-row lg:items-stretch">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[15px] font-extrabold tracking-tight text-ink">
              <BusFront className="h-4 w-4 text-royal-600" /> {bus?.name ?? 'Bustix coach'}
            </span>
            {bus ? <BusTypeBadge busType={bus.busType} /> : null}
            <span className="inline-flex items-center gap-1 rounded-full bg-gold-50 px-2 py-0.5 text-[10px] font-bold text-gold-800">
              <Star className="h-3 w-3 fill-current" /> 4.8
            </span>
          </div>

          <div className="mt-4 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 sm:mt-5 sm:gap-5">
            <div className="min-w-0">
              <p className="whitespace-nowrap font-display text-[22px] font-semibold leading-none text-royal-950 xs:text-[24px] sm:text-[26px] lg:text-[28px]">{formatTime(s.departAt)}</p>
              <p className="mt-1.5 flex max-w-[110px] items-center gap-1 text-[11px] font-semibold text-ink/55 sm:max-w-[150px] sm:text-xs">
                <MapPin className="h-3 w-3 shrink-0 text-royal-500" /> <span className="truncate">{route?.origin ?? 'Origin'}</span>
              </p>
            </div>
            <div className="flex min-w-0 flex-col items-center px-0.5">
              <span className="whitespace-nowrap text-[10px] font-bold uppercase tracking-wide text-ink/40 sm:tracking-wider">
                {formatDuration(s.durationMinutes)}
              </span>
              <div className="relative my-1.5 h-px w-full bg-gradient-to-r from-royal-300 via-espresso-300 to-royal-300">
                <span className="absolute -top-[3px] left-0 h-[7px] w-[7px] rounded-full border-2 border-royal-500 bg-white" />
                <span className="absolute -top-[3px] right-0 h-[7px] w-[7px] rounded-full border-2 border-espresso-400 bg-white" />
                <BusFront className="absolute left-1/2 top-1/2 hidden h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white text-royal-600 xs:block" />
              </div>
              <span className="hidden max-w-full truncate text-[11px] font-medium text-ink/40 xs:block">{route?.name ?? ''}</span>
            </div>
            <div className="min-w-0 text-right">
              <p className="whitespace-nowrap font-display text-[22px] font-semibold leading-none text-royal-950 xs:text-[24px] sm:text-[26px] lg:text-[28px]">{formatTime(s.arriveAt)}</p>
              <p className="mt-1.5 flex max-w-[110px] items-center justify-end gap-1 text-[11px] font-semibold text-ink/55 sm:ml-auto sm:max-w-[150px] sm:text-xs">
                <MapPin className="h-3 w-3 shrink-0 text-espresso-500" /> <span className="truncate">{route?.destination ?? 'Destination'}</span>
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-dashed border-espresso-900/10 pt-3.5 text-xs font-semibold text-ink/55 sm:mt-5 sm:pt-4">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="h-3.5 w-3.5 text-royal-600" /> {formatDate(s.departAt, 'weekday')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Armchair className="h-3.5 w-3.5 text-royal-600" /> {bus?.totalSeats ?? s.totalSeats ?? '—'} seats
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-royal-600" /> Departure {formatTime(s.departAt)}
            </span>
            {(route?.stops?.length ?? 0) > 0 ? (
              <span className="inline-flex items-center gap-1.5">Via {route!.stops.length} stop{route!.stops.length > 1 ? 's' : ''}</span>
            ) : null}
            {(bus?.amenities ?? []).slice(0, 3).map((a) => (
              <span key={a.id} className="inline-flex items-center gap-1 text-ink/45">
                <AmenityIcon name={a.name} icon={a.icon} className="h-3.5 w-3.5" /> {a.name}
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4 border-t border-dashed border-espresso-900/10 pt-4 lg:w-56 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
          <div className="flex items-end justify-between lg:flex-col lg:items-end lg:gap-1">
            <div className="text-left lg:text-right">
              <p className="text-[10px] font-bold uppercase tracking-wider text-ink/40">From</p>
              <p className="whitespace-nowrap font-display text-[24px] font-semibold leading-none text-royal-900 sm:text-[26px]">{formatLKR(item.lowestPrice)}</p>
              <p className="mt-0.5 text-[11px] text-ink/45">per person</p>
            </div>
            <Badge tone={lowSeats ? 'danger' : 'success'} className="lg:mt-2">
              <Users className="h-3 w-3" /> {item.availableSeats} seat{item.availableSeats === 1 ? '' : 's'} left
            </Badge>
          </div>
          <Link href={`/seat-selection/${s.id}?passengers=${passengers}`} className="w-full">
            <Button className="w-full" variant="default">
              Select seats <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </div>
      {lowSeats ? (
        <div className="border-t border-amber-100 bg-amber-50/70 px-5 py-2 text-[11.5px] font-semibold text-amber-800 sm:px-6">
          Selling fast — only {item.availableSeats} seat{item.availableSeats === 1 ? '' : 's'} remaining on this departure.
        </div>
      ) : null}
    </article>
  );
}

export function BusesExplorer({ params, initialResults }: BusesExplorerProps) {
  const router = useRouter();
  const [sort, setSort] = useState<SortKey>('departure');
  const [selectedTypes, setSelectedTypes] = useState<BusType[]>([]);
  const [selectedSlots, setSelectedSlots] = useState<string[]>([]);
  const [showSearch, setShowSearch] = useState(false);
  const [mobileFilters, setMobileFilters] = useState(false);
  const filterCloseRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!mobileFilters) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    filterCloseRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileFilters(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileFilters]);

  const queryKey = ['search', params.from, params.to, params.date, params.passengers];
  const { data: results = [], isFetching } = useQuery({
    queryKey,
    initialData: initialResults,
    queryFn: async () => {
      const qs = new URLSearchParams({
        from: params.from,
        to: params.to,
        date: params.date,
        passengers: String(params.passengers),
      });
      return api<SearchResultDto[]>(`/schedules/search?${qs.toString()}`);
    },
    staleTime: 15_000,
  });

  const availableTypes = useMemo(() => {
    const set = new Set<BusType>();
    for (const r of results) if (r.schedule.bus) set.add(r.schedule.bus.busType);
    return BUS_TYPE_ORDER.filter((t) => set.has(t));
  }, [results]);

  const filtered = useMemo(() => {
    const list = results.filter((r) => {
      const busType = r.schedule.bus?.busType;
      if (selectedTypes.length > 0 && (!busType || !selectedTypes.includes(busType))) return false;
      if (selectedSlots.length > 0) {
        const hour = colomboHour(r.schedule.departAt);
        const slotOk = selectedSlots.some((id) => {
          const slot = TIME_SLOTS.find((s) => s.id === id);
          return slot ? hour >= slot.from && hour < slot.to : true;
        });
        if (!slotOk) return false;
      }
      return true;
    });
    const uniq = list.filter((r, i, arr) => arr.findIndex((x) => x.schedule.id === r.schedule.id) === i);
    switch (sort) {
      case 'price':
        return [...uniq].sort((a, b) => a.lowestPrice - b.lowestPrice);
      case 'duration':
        return [...uniq].sort((a, b) => (a.schedule.durationMinutes ?? 1e9) - (b.schedule.durationMinutes ?? 1e9));
      case 'availability':
        return [...uniq].sort((a, b) => b.availableSeats - a.availableSeats);
      default:
        return [...uniq].sort((a, b) => new Date(a.schedule.departAt).getTime() - new Date(b.schedule.departAt).getTime());
    }
  }, [results, selectedTypes, selectedSlots, sort]);

  const activeFilterCount = selectedTypes.length + selectedSlots.length;

  const toggleValue = <T,>(list: T[], value: T, setter: (l: T[]) => void) => {
    setter(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
  };

  const today = colomboDateString();
  const dateChips = [-2, -1, 0, 1, 2]
    .map((d) => addDaysToDateString(params.date, d))
    .filter((d) => d >= today);

  const filterPanel = (
    <div className="space-y-6">
      <div>
        <p className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-ink/50">
          <SlidersHorizontal className="h-3.5 w-3.5" /> Bus type
        </p>
        <div className="mt-3 space-y-2.5">
          {availableTypes.length === 0 ? (
            <p className="text-xs text-ink/40">No departures to filter yet.</p>
          ) : (
            availableTypes.map((t) => (
              <label key={t} className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm font-medium text-ink/75">
                <Checkbox
                  checked={selectedTypes.includes(t)}
                  onCheckedChange={() => toggleValue(selectedTypes, t, setSelectedTypes)}
                />
                {BUS_TYPE_LABELS[t]}
                <span className="ml-auto text-xs text-ink/35">
                  {results.filter((r) => r.schedule.bus?.busType === t).length}
                </span>
              </label>
            ))
          )}
        </div>
      </div>
      <div className="h-px bg-espresso-900/10" />
      <div>
        <p className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-ink/50">
          <Clock className="h-3.5 w-3.5" /> Departure time
        </p>
        <div className="mt-3 space-y-2.5">
          {TIME_SLOTS.map((slot) => (
            <label key={slot.id} className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm font-medium text-ink/75">
              <Checkbox
                checked={selectedSlots.includes(slot.id)}
                onCheckedChange={() => toggleValue(selectedSlots, slot.id, setSelectedSlots)}
              />
              <span>
                {slot.label}
                <span className="ml-1.5 text-xs text-ink/40">{slot.sub}</span>
              </span>
            </label>
          ))}
        </div>
      </div>
      {activeFilterCount > 0 ? (
        <Button
          variant="ghost"
          size="sm"
          className="w-full"
          onClick={() => {
            setSelectedTypes([]);
            setSelectedSlots([]);
          }}
        >
          <X className="h-3.5 w-3.5" /> Clear all filters
        </Button>
      ) : null}
    </div>
  );

  return (
    <div className="bg-gradient-to-b from-royal-50/70 via-cream to-cream pb-16">
      <div className="border-b border-espresso-900/10 bg-white/70 backdrop-blur">
        <div className="container flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:py-4">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-royal-700">
              <MapPin className="h-3.5 w-3.5" /> {params.from} → {params.to}
            </p>
            <h1 className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-display text-[22px] font-semibold leading-tight text-ink sm:text-2xl lg:text-[28px]">
              {formatDate(params.date, 'long')}
              <span className="font-sans text-[13px] font-semibold text-ink/45 sm:text-sm">
                · {params.passengers} passenger{params.passengers > 1 ? 's' : ''}
              </span>
            </h1>
          </div>
          <Button
            variant="outline"
            className="w-full sm:w-auto"
            aria-expanded={showSearch}
            aria-controls="modify-search"
            onClick={() => setShowSearch((v) => !v)}
          >
            <Filter className="h-4 w-4" /> {showSearch ? 'Hide search' : 'Modify search'}
          </Button>
        </div>
        {showSearch ? (
          <div id="modify-search" className="container pb-5">
            <SearchForm variant="panel" initial={params} />
          </div>
        ) : null}
      </div>

      <div className="container pt-6">
        {dateChips.length > 0 ? (
          <div className="no-scrollbar -mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-0.5 sm:mx-0 sm:mb-6 sm:flex-wrap sm:overflow-visible sm:px-0">
            {dateChips.map((d) => {
              const active = d === params.date;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    const qs = new URLSearchParams({
                      from: params.from,
                      to: params.to,
                      date: d,
                      passengers: String(params.passengers),
                    });
                    router.push(`/buses?${qs.toString()}`);
                  }}
                  className={cn(
                    'min-h-[44px] whitespace-nowrap rounded-xl border px-3.5 py-2 text-xs font-bold transition',
                    active
                      ? 'border-royal-700 bg-royal-700 text-white shadow-sm'
                      : 'border-espresso-900/10 bg-white text-ink/65 hover:border-royal-200 hover:text-royal-800',
                  )}
                >
                  {d === today ? 'Today' : d === addDaysToDateString(today, 1) ? 'Tomorrow' : formatDate(d, 'weekday')}
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-[250px_1fr]">
          <aside className="hidden lg:block">
            <div className="sticky top-24 rounded-2xl border border-espresso-900/10 bg-white p-5 shadow-card">
              <p className="mb-4 flex items-center gap-2 text-sm font-bold text-ink">
                <SlidersHorizontal className="h-4 w-4 text-royal-600" /> Filters
                {activeFilterCount > 0 ? (
                  <span className="ml-auto rounded-full bg-royal-700 px-2 py-0.5 text-[10px] font-extrabold text-white">{activeFilterCount}</span>
                ) : null}
              </p>
              {filterPanel}
            </div>
          </aside>

          <div>
            <div className="mb-4 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
              <p className="text-sm font-semibold text-ink/55">
                <span className="font-extrabold text-ink">{filtered.length}</span> departure{filtered.length === 1 ? '' : 's'} found
                {isFetching ? <span className="ml-2 text-xs text-royal-600">Updating…</span> : null}
              </p>
              <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
                <button
                  type="button"
                  onClick={() => setMobileFilters(true)}
                  aria-haspopup="dialog"
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-espresso-900/10 bg-white px-3.5 py-2 text-xs font-bold text-ink/70 lg:hidden"
                >
                  <Filter className="h-3.5 w-3.5" /> Filters {activeFilterCount > 0 ? `(${activeFilterCount})` : ''}
                </button>
                <label className="flex min-w-0 flex-1 items-center gap-2 text-xs font-semibold text-ink/50 sm:flex-none">
                  <span className="sr-only sm:not-sr-only">Sort by</span>
                  <select
                    value={sort}
                    aria-label="Sort departures"
                    onChange={(e) => setSort(e.target.value as SortKey)}
                    className="h-11 min-w-0 flex-1 rounded-xl border border-espresso-900/15 bg-white px-3 text-xs font-bold text-ink shadow-sm focus:border-royal-400 focus:outline-none focus:ring-2 focus:ring-royal-500/20 sm:flex-none"
                  >
                    <option value="departure">Earliest departure</option>
                    <option value="price">Lowest price</option>
                    <option value="duration">Shortest journey</option>
                    <option value="availability">Most seats available</option>
                  </select>
                </label>
              </div>
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                icon={<SearchX />}
                title="No buses match your search"
                description={
                  activeFilterCount > 0
                    ? 'Try removing a filter or two to see more departures.'
                    : 'There are no scheduled departures for this route and date. Try a nearby date or another route.'
                }
                action={
                  activeFilterCount > 0 ? (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setSelectedTypes([]);
                        setSelectedSlots([]);
                      }}
                    >
                      Clear filters
                    </Button>
                  ) : (
                    <Link href="/">
                      <Button variant="outline">Plan another trip</Button>
                    </Link>
                  )
                }
              />
            ) : (
              <div className="space-y-4">
                {filtered.map((item) => (
                  <ScheduleCard key={item.schedule.id} item={item} passengers={params.passengers} />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {mobileFilters ? (
        <div className="fixed inset-0 z-50 flex items-end bg-royal-950/45 backdrop-blur-sm lg:hidden" onClick={() => setMobileFilters(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="filters-title"
            className="max-h-[90dvh] w-full overflow-y-auto overscroll-contain rounded-t-[24px] bg-white p-5 pb-8 shadow-2xl scrollbar-thin sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-5 flex items-center justify-between gap-3">
              <p id="filters-title" className="text-lg font-bold text-ink">Filters</p>
              <button
                ref={filterCloseRef}
                type="button"
                aria-label="Close filters"
                onClick={() => setMobileFilters(false)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-ink/55 transition hover:bg-espresso-900/5 active:scale-95"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {filterPanel}
            <Button className="mt-6 w-full" onClick={() => setMobileFilters(false)}>
              Show {filtered.length} result{filtered.length === 1 ? '' : 's'}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function BusesLoadingSkeleton({ from, to, date }: { from: string; to: string; date: string }) {
  return (
    <div className="container py-8">
      <p className="text-sm font-semibold text-ink/50">
        {from} → {to} · {formatDate(date, 'weekday')}
      </p>
      <div className="mt-4 space-y-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex gap-6 rounded-2xl border border-espresso-900/10 bg-white p-6">
            <div className="flex-1 space-y-3">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-8 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
            <Skeleton className="h-24 w-32" />
          </div>
        ))}
      </div>
    </div>
  );
}
