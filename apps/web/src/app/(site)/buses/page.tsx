import type { Metadata } from 'next';
import Link from 'next/link';
import type { SearchResultDto } from '@bustix/shared-types';
import { serverFetch } from '@/lib/auth';
import { colomboDateString } from '@/lib/utils';
import { SearchForm } from '@/components/search/search-form';
import { BusesExplorer } from '@/components/search/buses-explorer';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = { title: 'Find buses' };
export const dynamic = 'force-dynamic';

interface Props {
  searchParams: { from?: string; to?: string; date?: string; passengers?: string };
}

export default async function BusesPage({ searchParams }: Props) {
  const from = (searchParams.from ?? '').trim();
  const to = (searchParams.to ?? '').trim();
  const date = (searchParams.date ?? '').trim();
  const passengers = Math.min(Math.max(parseInt(searchParams.passengers ?? '1', 10) || 1, 1), 10);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const today = colomboDateString();

  if (!from || !to || !validDate || from.toLowerCase() === to.toLowerCase()) {
    return (
      <div className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 bg-hero-radial" />
        <div className="container relative py-10 sm:py-14 lg:py-16">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-royal-700">Plan your journey</p>
            <h1 className="heading-page mt-2.5">Where shall we take you?</h1>
            <p className="mx-auto mt-3 max-w-md text-sm text-ink/60">Pick your cities and travel date to see live departures and seats.</p>
          </div>
          <div className="mx-auto mt-7 max-w-5xl sm:mt-8">
            <SearchForm variant="hero" initial={{ from, to, date: validDate ? date : today, passengers }} />
          </div>
          {from && to && from.toLowerCase() === to.toLowerCase() ? (
            <p className="mt-4 text-center text-sm font-semibold text-rose-600">Origin and destination cannot be the same.</p>
          ) : null}
        </div>
      </div>
    );
  }

  const qs = new URLSearchParams({ from, to, date, passengers: String(passengers) }).toString();
  const results = (await serverFetch<SearchResultDto[]>(`/schedules/search?${qs}`)) ?? [];

  return (
    <>
      <BusesExplorer params={{ from, to, date, passengers }} initialResults={results} />
      {results.length === 0 ? (
        <div className="container -mt-8 pb-12">
          <div className="rounded-2xl border border-dashed border-espresso-900/15 bg-white/70 p-5 text-center text-xs text-ink/45">
            Looking for a different day?{' '}
            <Link href="/" className="font-bold text-royal-700 hover:underline">
              Search again
            </Link>{' '}
            or{' '}
            <Link href="/contact" className="font-bold text-royal-700 hover:underline">
              ask our team
            </Link>{' '}
            about charter options.
          </div>
        </div>
      ) : null}
    </>
  );
}
