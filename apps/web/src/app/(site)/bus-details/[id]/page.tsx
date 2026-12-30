import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  BusFront,
  CalendarDays,
  CheckCircle2,
  MapPin,
  ShieldCheck,
  Snowflake,
  Star,
  Users,
} from 'lucide-react';
import type { BusDto, ScheduleDto, ScheduleSeatDto } from '@bustix/shared-types';
import { serverFetch } from '@/lib/auth';
import { BUS_TYPE_LABELS, cn, formatDate, formatDuration, formatLKR, formatTime } from '@/lib/utils';
import { AmenityIcon, BusTypeBadge, busVisualClass } from '@/components/bus/bus-bits';
import { SeatMap2D, SeatLegend } from '@/components/bus/seat-map-2d';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

interface Props {
  params: { id: string };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const bus = await serverFetch<BusDto>(`/buses/${params.id}`);
  return { title: bus ? `${bus.name}` : 'Bus details' };
}

export default async function BusDetailsPage({ params }: Props) {
  const [bus, upcoming] = await Promise.all([
    serverFetch<BusDto>(`/buses/${params.id}`),
    serverFetch<ScheduleDto[]>(`/buses/${params.id}/upcoming`),
  ]);
  if (!bus) notFound();

  const schedules = upcoming ?? [];
  const previewSeats: ScheduleSeatDto[] = (bus.seats ?? []).map((s) => ({
    scheduleSeatId: s.id,
    seatId: s.id,
    seatNumber: s.seatNumber,
    seatLetter: s.seatLetter,
    row: s.row,
    column: s.column,
    side: s.side,
    category: s.category,
    x: s.x,
    z: s.z,
    status: 'AVAILABLE',
    price: 0,
    heldUntil: null,
    heldByMe: false,
    isActive: s.isActive,
    passengerGender: null,
  }));

  return (
    <div className="bg-gradient-to-b from-royal-50/70 via-cream to-cream pb-16">
      <div className="container pt-6">
        <Link href="/buses" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink/60 transition hover:text-royal-700">
          <ArrowLeft className="h-4 w-4" /> Back to search
        </Link>
      </div>

      {/* HERO */}
      <section className="container mt-5">
        <div className={cn('relative overflow-hidden rounded-[30px] bg-gradient-to-br p-7 text-white shadow-lift sm:p-10', busVisualClass(bus.busType))}>
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(600px_300px_at_85%_0%,rgba(255,255,255,0.2),transparent_60%)]" />
          <div className="pointer-events-none absolute -bottom-16 -right-10 h-56 w-56 rounded-full border-[22px] border-white/10" />
          <div className="relative flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="dark">{BUS_TYPE_LABELS[bus.busType]}</Badge>
                {bus.status === 'ACTIVE' ? (
                  <Badge tone="dark" className="text-emerald-200">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" /> In service
                  </Badge>
                ) : null}
              </div>
              <h1 className="heading-hero mt-4 break-words">{bus.name}</h1>
              <p className="mt-2 text-sm font-medium text-white/65">
                Operated by {bus.operatorName} · {bus.registrationNumber}
              </p>
              {bus.description ? <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-white/70">{bus.description}</p> : null}
              <div className="mt-6 flex flex-wrap gap-2">
                {bus.amenities.map((a) => (
                  <span key={a.id} className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white/85 backdrop-blur">
                    <AmenityIcon name={a.name} icon={a.icon} className="h-3.5 w-3.5 text-gold-300" /> {a.name}
                  </span>
                ))}
              </div>
            </div>

            <div className="grid shrink-0 grid-cols-3 gap-px overflow-hidden rounded-2xl border border-white/15 bg-white/10 text-center backdrop-blur lg:w-[340px]">
              <div className="bg-royal-950/30 px-3 py-4">
                <Users className="mx-auto h-4 w-4 text-gold-300" />
                <p className="mt-2 text-xl font-extrabold">{bus.totalSeats}</p>
                <p className="text-[10px] font-bold uppercase tracking-wider text-white/50">Seats</p>
              </div>
              <div className="bg-royal-950/30 px-3 py-4">
                <BusFront className="mx-auto h-4 w-4 text-gold-300" />
                <p className="mt-2 text-xl font-extrabold">{bus.seatingTemplate === 'LUXURY_2_1' ? '2+1' : '2+2'}</p>
                <p className="text-[10px] font-bold uppercase tracking-wider text-white/50">Layout</p>
              </div>
              <div className="bg-royal-950/30 px-3 py-4">
                <CalendarDays className="mx-auto h-4 w-4 text-gold-300" />
                <p className="mt-2 text-xl font-extrabold">{bus.upcomingSchedules ?? schedules.length}</p>
                <p className="text-[10px] font-bold uppercase tracking-wider text-white/50">Trips</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="container mt-8 grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
        {/* CABIN LAYOUT */}
        <div className="rounded-2xl border border-espresso-900/10 bg-white p-6 shadow-card">
          <div className="flex items-center justify-between">
            <div>
              <p className="label-caps">Cabin layout</p>
              <h2 className="mt-1 text-xl font-bold text-ink">{bus.seatingTemplate === 'LUXURY_2_1' ? '2 + 1 Luxury' : '2 + 2 Standard'}</h2>
            </div>
            <Badge tone="royal">{bus.totalSeats} seats</Badge>
          </div>
          <div className="mt-6">
            {bus.seatLayout && previewSeats.length > 0 ? (
              <SeatMap2D
                layout={bus.seatLayout}
                seats={previewSeats}
                selectedIds={[]}
                interactive={false}
                compact
                showPrice={false}
              />
            ) : (
              <p className="rounded-xl border border-dashed border-espresso-900/15 p-8 text-center text-sm text-ink/45">
                Seat layout preview is not available for this bus.
              </p>
            )}
          </div>
          <div className="mt-5 rounded-xl bg-espresso-50/70 p-4">
            <SeatLegend />
            <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-ink/55">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-600" />
              Seats marked in gold are premium single seats with extra width and legroom, available only on 2+1 luxury coaches.
            </p>
          </div>
        </div>

        {/* UPCOMING */}
        <div>
          <div className="mb-4 flex items-end justify-between gap-3">
            <div>
              <p className="label-caps">Upcoming departures</p>
              <h2 className="mt-1 text-xl font-bold text-ink">Book this coach</h2>
            </div>
            <Link href="/buses" className="text-sm font-bold text-royal-700 hover:underline">
              All departures
            </Link>
          </div>

          {schedules.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-espresso-900/15 bg-white/60 p-10 text-center">
              <p className="text-sm font-semibold text-ink/70">No scheduled trips right now</p>
              <p className="mt-1 text-xs text-ink/45">Check back soon or explore other buses from the search page.</p>
              <Link href="/buses" className="mt-4 inline-block">
                <Button variant="outline" size="sm">
                  Find other trips
                </Button>
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {schedules.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-col gap-4 rounded-2xl border border-espresso-900/10 bg-white p-5 shadow-card transition hover:border-royal-200 hover:shadow-lift sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-4">
                    <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl bg-royal-50 text-royal-800">
                      <span className="text-[9px] font-bold uppercase tracking-wider opacity-60">{formatDate(s.departAt, 'weekday').split(',')[0]}</span>
                      <span className="font-display text-xl font-semibold leading-none">{formatDate(s.departAt).split(' ')[0]}</span>
                    </div>
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-x-2 text-sm font-extrabold text-ink">
                        {s.route?.origin} <ArrowRight className="h-3.5 w-3.5 text-royal-500" /> {s.route?.destination}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-ink/50">
                        <span>{formatTime(s.departAt)} → {formatTime(s.arriveAt)}</span>
                        <span>· {formatDuration(s.durationMinutes)}</span>
                        <span className="inline-flex items-center gap-1">
                          · <MapPin className="h-3 w-3" /> {s.route?.name}
                        </span>
                      </p>
                      <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink/45">
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <Users className="h-3.5 w-3.5 text-emerald-600" /> {s.availableSeats ?? '—'} seats available
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Snowflake className="h-3 w-3" /> {BUS_TYPE_LABELS[bus.busType]}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-4 border-t border-dashed border-espresso-900/10 pt-4 sm:flex-col sm:items-end sm:border-0 sm:pt-0">
                    <div className="sm:text-right">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-ink/40">From</p>
                      <p className="font-display text-2xl font-semibold leading-none text-royal-900">
                        {s.basePrice != null ? formatLKR(s.basePrice) : '—'}
                      </p>
                    </div>
                    <Link href={`/seat-selection/${s.id}`}>
                      <Button size="sm">
                        Select seats <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-4 rounded-2xl border border-espresso-900/10 bg-white/70 px-5 py-4 text-xs font-semibold text-ink/55">
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-royal-600" /> Secure seat locking
            </span>
            <span className="inline-flex items-center gap-2">
              <Star className="h-4 w-4 text-gold-500" /> 4.8 traveller rating
            </span>
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Instant QR e-ticket
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
