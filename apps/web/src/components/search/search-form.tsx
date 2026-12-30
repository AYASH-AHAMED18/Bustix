'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftRight, CalendarDays, MapPin, Search, Users } from 'lucide-react';
import { toast } from 'sonner';
import type { RouteDto } from '@bustix/shared-types';
import { api } from '@/lib/api';
import { addDaysToDateString, cn, colomboDateString } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';

export interface SearchFormProps {
  variant?: 'hero' | 'panel';
  initial?: { from?: string; to?: string; date?: string; passengers?: number };
  className?: string;
}

export function SearchForm({ variant = 'hero', initial, className }: SearchFormProps) {
  const router = useRouter();
  const today = colomboDateString();
  const maxDate = addDaysToDateString(today, 60);

  const [from, setFrom] = useState(initial?.from ?? '');
  const [to, setTo] = useState(initial?.to ?? '');
  const [date, setDate] = useState(initial?.date && initial.date >= today ? initial.date : today);
  const [passengers, setPassengers] = useState(String(initial?.passengers ?? 1));

  useEffect(() => {
    setFrom(initial?.from ?? '');
    setTo(initial?.to ?? '');
  }, [initial?.from, initial?.to]);

  useEffect(() => {
    if (initial?.date && initial.date >= today) setDate(initial.date);
  }, [initial?.date, today]);

  useEffect(() => {
    if (initial?.passengers) setPassengers(String(initial.passengers));
  }, [initial?.passengers]);

  const { data: routes = [] } = useQuery({
    queryKey: ['routes', 'public'],
    queryFn: async () => {
      const res = await api<RouteDto[] | { items: RouteDto[] }>('/routes');
      return Array.isArray(res) ? res : res.items ?? [];
    },
    staleTime: 5 * 60_000,
  });

  const cities = useMemo(
    () =>
      Array.from(new Set(routes.flatMap((r) => [r.origin, r.destination]).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b),
      ),
    [routes],
  );

  const optionsFor = (value: string) => (value && !cities.includes(value) ? [value, ...cities] : cities);

  function swap() {
    if (!from && !to) return;
    const nextFrom = to;
    const nextTo = from;
    setFrom(nextFrom);
    setTo(nextTo);
  }

  function submit() {
    const origin = from.trim();
    const destination = to.trim();

    if (!origin || !destination) {
      toast.error('Choose your origin and destination');
      return;
    }
    if (origin === destination) {
      toast.error('Origin and destination must be different');
      return;
    }
    if (!date) {
      toast.error('Pick a travel date');
      return;
    }
    if (date < today) {
      toast.error('Travel date cannot be in the past');
      return;
    }
    const params = new URLSearchParams({ from: origin, to: destination, date, passengers });
    router.push(`/buses?${params.toString()}`);
  }

  const hero = variant === 'hero';

  return (
    <form
      aria-label="Search buses"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className={cn(
        hero
          ? 'rounded-[24px] border border-white/60 bg-white/95 p-4 shadow-[0_30px_80px_-30px_rgba(28,12,46,0.45)] backdrop-blur-xl sm:rounded-[28px] sm:p-5'
          : 'rounded-2xl border border-espresso-900/10 bg-white p-4 shadow-card sm:p-5',
        className,
      )}
    >
      <div className="grid grid-cols-1 gap-x-3 gap-y-3.5 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.1fr)_auto_minmax(0,1.1fr)_minmax(0,0.92fr)_minmax(0,0.78fr)_auto] lg:items-end">
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="sf-from" className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-royal-600" /> From
            </span>
            <button
              type="button"
              onClick={swap}
              className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-bold text-royal-700 transition hover:bg-royal-50 lg:hidden"
            >
              <ArrowLeftRight className="h-3 w-3" /> Swap
            </button>
          </Label>
          <Select id="sf-from" name="from" value={from} onChange={(e) => setFrom(e.target.value)} required>
            <option value="" disabled>
              Departure city
            </option>
            {optionsFor(from).map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </Select>
        </div>

        <div className="hidden pb-1 lg:flex">
          <button
            type="button"
            onClick={swap}
            aria-label="Swap origin and destination"
            title="Swap origin and destination"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-espresso-900/10 bg-espresso-50 text-espresso-700 transition hover:border-royal-300 hover:bg-royal-50 hover:text-royal-800 active:scale-95"
          >
            <ArrowLeftRight className="h-4 w-4" />
          </button>
        </div>

        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="sf-to" className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-espresso-600" /> To
          </Label>
          <Select id="sf-to" name="to" value={to} onChange={(e) => setTo(e.target.value)} required>
            <option value="" disabled>
              Destination
            </option>
            {optionsFor(to).map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </Select>
        </div>

        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="sf-date" className="flex items-center gap-1.5">
            <CalendarDays className="h-3.5 w-3.5 text-royal-600" /> Travel date
          </Label>
          <Input
            id="sf-date"
            name="date"
            type="date"
            min={today}
            max={maxDate}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
          />
        </div>

        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="sf-passengers" className="flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-espresso-600" /> Passengers
          </Label>
          <Select id="sf-passengers" name="passengers" value={passengers} onChange={(e) => setPassengers(e.target.value)}>
            {Array.from({ length: 6 }).map((_, i) => (
              <option key={i + 1} value={String(i + 1)}>
                {i + 1} {i === 0 ? 'passenger' : 'passengers'}
              </option>
            ))}
          </Select>
        </div>

        <Button
          type="submit"
          size={hero ? 'lg' : 'default'}
          variant="espresso"
          className={cn('h-12 w-full rounded-xl lg:w-auto', hero ? 'px-7' : 'h-11')}
        >
          <Search className="h-4 w-4" />
          Search buses
        </Button>
      </div>
      {hero ? (
        <p className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] font-medium text-ink/50 sm:text-xs">
          <span className="inline-flex items-center gap-1.5">Instant e-tickets with QR</span>
          <span className="hidden h-1 w-1 rounded-full bg-ink/25 sm:inline-block" />
          <span>Free cancellation on selected trips</span>
          <span className="hidden h-1 w-1 rounded-full bg-ink/25 sm:inline-block" />
          <span>Pick your exact seat in 3D before paying</span>
        </p>
      ) : null}
    </form>
  );
}
