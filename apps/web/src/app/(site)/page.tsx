import Link from 'next/link';
import {
  ArrowRight,
  Armchair,
  BadgeCheck,
  Bus,
  CalendarClock,
  CreditCard,
  Headphones,
  MapPin,
  QrCode,
  ShieldCheck,
  Sparkles,
  Ticket,
  Timer,
  Wallet,
} from 'lucide-react';
import type { BusDto, RouteDto } from '@bustix/shared-types';
import { serverFetch } from '@/lib/auth';
import { addDaysToDateString, colomboDateString, formatDuration } from '@/lib/utils';
import { SearchForm } from '@/components/search/search-form';
import { BusCard } from '@/components/bus/bus-card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/controls';
import { SectionHeading } from '@/components/layout/section-heading';

export const dynamic = 'force-dynamic';

const FAQS = [
  {
    q: 'How does the 3D seat selection work?',
    a: 'Every bus interior is generated procedurally from its real seat layout. Rotate the cabin, zoom in and tap any seat to see its position, category and price before you commit. A synced 2D plan view is always available too.',
  },
  {
    q: 'How long are my seats held while I pay?',
    a: 'Once you continue to checkout, your seats are held for a limited window (10 minutes by default). The timer is visible at every step, and seats are automatically released if payment is not completed in time.',
  },
  {
    q: 'Can two people book the same seat?',
    a: 'No. Seat locks are enforced inside serializable database transactions with row-level locking, so the first confirmed booking wins. If someone else takes a seat while you are choosing, it updates live in your seat map.',
  },
  {
    q: 'What payment methods are supported?',
    a: 'Bustix supports PayHere (cards, online banking and e-wallets) and includes a built-in sandbox gateway for local development. All payments are verified server-side with signed webhooks before tickets are issued.',
  },
  {
    q: 'How do I get my ticket?',
    a: 'Confirmed bookings instantly receive a digital ticket with a QR code and downloadable PDF. Present the QR code to our boarding staff for verification — you can also access it anytime under My Bookings.',
  },
  {
    q: 'Can I cancel or change my booking?',
    a: 'You can cancel an unpaid booking for free, or a confirmed booking before departure. Refunds are processed to your original payment method; bookings cancelled due to a schedule change are fully refunded automatically.',
  },
];

const STEPS = [
  {
    icon: MapPin,
    title: 'Search your route',
    text: 'Pick your origin, destination and travel date. Compare departures, bus classes and live seat availability.',
  },
  {
    icon: Armchair,
    title: 'Choose your seat in 3D',
    text: 'Step inside the bus, rotate the cabin and tap your favourite seat. Seats lock instantly so nobody else can take them.',
  },
  {
    icon: QrCode,
    title: 'Pay & board with QR',
    text: 'Pay securely online and receive your e-ticket and PDF instantly. Show the QR at boarding and enjoy the ride.',
  },
];

const FEATURES = [
  {
    icon: ShieldCheck,
    title: 'Locked, conflict-free seats',
    text: 'Serializable transactions and row locking guarantee a seat is never sold twice — even under heavy load.',
  },
  {
    icon: Timer,
    title: 'Live seat holds',
    text: 'Holds expire automatically and updates stream in real time, so the map in front of you is always accurate.',
  },
  {
    icon: CreditCard,
    title: 'Secure payments',
    text: 'Server-verified PayHere webhooks, signed payment payloads and idempotent settlement keep every transaction safe.',
  },
  {
    icon: Ticket,
    title: 'Instant QR e-tickets',
    text: 'Verifiable tickets with QR scanning and beautifully designed PDFs delivered the moment payment succeeds.',
  },
  {
    icon: CalendarClock,
    title: 'Flexible schedules',
    text: 'Daily and weekly recurring schedules, fare management, promo codes and holiday pricing built in.',
  },
  {
    icon: Headphones,
    title: 'Real human support',
    text: 'Our Colombo-based team is available every day from 6am to 10pm via phone, email or live contact form.',
  },
];

const TESTIMONIALS = [
  {
    name: 'Sachini Perera',
    role: 'Colombo → Kandy',
    quote:
      'Choosing a seat in 3D is such a fun touch — I picked the front single seat and watched the hill country roll by. The e-ticket QR scanned in seconds.',
  },
  {
    name: 'Pasindu Fernando',
    role: 'Colombo → Galle',
    quote:
      'Booked late on a Friday night for the next morning. The seat hold timer kept my seat while I found my card, and the PDF ticket arrived instantly.',
  },
  {
    name: 'Anushka Silva',
    role: 'Kandy → Nuwara Eliya',
    quote:
      'The cabin view felt like a showroom. Clear pricing, no hidden fees, and the bus was exactly the luxury class I booked. Bustix is my default now.',
  },
];

export default async function HomePage() {
  const [buses, routes] = await Promise.all([
    serverFetch<BusDto[]>('/buses/featured?limit=6'),
    serverFetch<RouteDto[] | { items: RouteDto[] }>('/routes'),
  ]);
  const featuredBuses = buses ?? [];
  const routeList = Array.isArray(routes) ? routes : routes?.items ?? [];
  const tomorrow = addDaysToDateString(colomboDateString(), 1);

  return (
    <>
      {/* HERO */}
      <section className="relative overflow-hidden bg-hero-radial">
        <div className="pointer-events-none absolute inset-0 bg-grid opacity-70" />
        <div className="pointer-events-none absolute -right-40 top-10 h-[420px] w-[420px] rounded-full bg-royal-300/25 blur-3xl" />
        <div className="pointer-events-none absolute -left-32 bottom-0 h-[360px] w-[360px] rounded-full bg-gold-300/25 blur-3xl" />
        <div className="container relative pb-10 pt-6 sm:pb-14 sm:pt-10 lg:pb-20 lg:pt-12">
          <div className="grid items-center gap-10 lg:grid-cols-[1.08fr_0.92fr]">
            <div className="animate-fade-up">
              <Badge tone="royal" className="mb-5 gap-1.5 bg-white/70 px-3 py-1">
                <Sparkles className="h-3.5 w-3.5" /> Sri Lanka&apos;s premium intercity travel
              </Badge>
              <h1 className="heading-hero">
                Your seat, your view,
                <br />
                <span className="italic text-gradient-royal">the island</span> at your pace.
              </h1>
              <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-ink/65 sm:mt-5 sm:text-base lg:text-[17px]">
                Skip the counter queues. Explore every cabin in interactive 3D, choose the exact seat you want, and get
                a QR e-ticket the moment you pay.
              </p>
            </div>

            {/* Hero visual */}
            <div className="relative hidden min-h-[430px] lg:block" aria-hidden="true">
              <div className="absolute right-2 top-2 w-[330px] rotate-3 xl:right-6 rounded-[28px] border border-white/60 bg-royal-gradient p-6 text-white shadow-[0_40px_90px_-30px_rgba(28,12,46,0.6)]">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-white/70">
                    <Bus className="h-4 w-4" /> Bustix Royal
                  </div>
                  <span className="rounded-full bg-gold-400 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-espresso-950">
                    AC Luxury
                  </span>
                </div>
                <div className="mt-8 flex items-end justify-between">
                  <div>
                    <p className="font-display text-[28px] font-semibold leading-none">Colombo</p>
                    <p className="mt-1.5 whitespace-nowrap text-[11px] font-medium text-white/60">Fort Central</p>
                    <p className="whitespace-nowrap text-[10px] font-semibold text-white/40">07:30 AM</p>
                  </div>
                  <div className="mb-2 flex-1 px-4">
                    <div className="relative h-px w-full bg-white/25">
                      <span className="absolute -top-[3px] left-0 h-2 w-2 rounded-full bg-gold-400" />
                      <span className="absolute -top-[3px] right-0 h-2 w-2 rounded-full bg-white/60" />
                    </div>
                    <p className="mt-2 text-center text-[10px] font-semibold uppercase tracking-widest text-white/50">3h 30m</p>
                  </div>
                  <div className="text-right">
                    <p className="font-display text-[28px] font-semibold leading-none">Kandy</p>
                    <p className="mt-1.5 whitespace-nowrap text-[11px] font-medium text-white/60">Clock Tower</p>
                    <p className="whitespace-nowrap text-[10px] font-semibold text-white/40">11:00 AM</p>
                  </div>
                </div>
                <div className="mt-7 grid grid-cols-3 gap-2 rounded-2xl bg-white/10 p-3 text-center">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-white/50">Seat</p>
                    <p className="mt-0.5 text-lg font-extrabold text-gold-300">1A</p>
                  </div>
                  <div className="border-x border-white/10">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-white/50">Class</p>
                    <p className="mt-0.5 text-lg font-extrabold">Luxury</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-white/50">Fare</p>
                    <p className="mt-0.5 text-lg font-extrabold text-gold-300">LKR 2,100</p>
                  </div>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-dashed border-white/20 pt-4">
                  <div className="flex gap-1">
                    {Array.from({ length: 18 }).map((_, i) => (
                      <span key={i} className={`h-6 w-[3px] rounded-full ${i % 3 === 0 ? 'bg-white/70' : 'bg-white/30'}`} />
                    ))}
                  </div>
                  <QrCode className="h-9 w-9 text-white/80" />
                </div>
              </div>

              <div className="absolute bottom-2 left-0 w-[260px] -rotate-3 rounded-3xl border border-espresso-900/10 bg-white/95 p-5 shadow-[0_30px_70px_-30px_rgba(58,35,27,0.5)] backdrop-blur">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-ink/45">Cabin view · 2+1</p>
                  <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" /> Live
                  </span>
                </div>
                <div className="mt-4 space-y-2">
                  {[
                    ['1A', 'available'],
                    ['1B', 'selected'],
                    ['1C', 'held'],
                  ].map(([label, state]) => (
                    <div key={label} className="flex items-center justify-between gap-3">
                      <span className="text-[11px] font-bold text-ink/50">{label}</span>
                      <div className="flex flex-1 items-center gap-2">
                        {[0, 1, 2].map((i) => (
                          <div key={i} className="h-8 flex-1 rounded-lg border border-espresso-900/10 bg-espresso-50">
                            {i === 1 ? (
                              <div className="relative h-full w-full">
                                <span
                                  className={`absolute inset-0 flex items-center justify-center rounded-lg text-[10px] font-extrabold ${
                                    state === 'selected'
                                      ? 'bg-royal-600 text-white shadow-[0_6px_14px_-6px_rgba(86,43,127,0.8)]'
                                      : state === 'held'
                                        ? 'bg-amber-400 text-espresso-950'
                                        : 'border-2 border-emerald-400/70 bg-white text-emerald-700'
                                  }`}
                                >
                                  {i + 1}
                                </span>
                              </div>
                            ) : (
                              <span className="flex h-full items-center justify-center text-[10px] font-bold text-ink/25">{i + 1}</span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                <p className="mt-4 text-[11px] leading-relaxed text-ink/50">
                  Rotate, zoom and pick from a realistic cabin — reserved seats update in real time.
                </p>
              </div>

              <div className="absolute -right-2 bottom-6 flex animate-float items-center gap-2.5 rounded-2xl border border-espresso-900/10 bg-white px-4 py-3 shadow-lift">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gold-100 text-gold-700">
                  <Wallet className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-ink/45">Paid securely</p>
                  <p className="text-sm font-extrabold text-ink">LKR 2,100.00</p>
                </div>
              </div>
            </div>
          </div>

          {/* Search */}
          <div className="relative mt-8 animate-fade-up lg:mt-10">
            <SearchForm variant="hero" />
            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-semibold text-ink/60 sm:text-[13px]">
              <span className="inline-flex items-center gap-2">
                <BadgeCheck className="h-4 w-4 text-royal-600" /> Instant confirmation
              </span>
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-royal-600" /> Secure PayHere checkout
              </span>
              <span className="inline-flex items-center gap-2">
                <QrCode className="h-4 w-4 text-royal-600" /> QR boarding pass
              </span>
            </div>
          </div>

          {/* Stats */}
          <div className="mt-10 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-espresso-900/10 bg-espresso-900/10 sm:mt-12 sm:grid-cols-4">
            {[
              { value: `${featuredBuses.length || 6}+`, label: 'Luxury buses in fleet' },
              { value: `${routeList.length || 6}`, label: 'Curated island routes' },
              { value: '3D', label: 'Interactive seat picking' },
              { value: '4.9/5', label: 'Average traveller rating' },
            ].map((s) => (
              <div key={s.label} className="bg-white/85 px-4 py-4 backdrop-blur sm:px-5 sm:py-5">
                <p className="font-display text-2xl font-semibold text-royal-900 sm:text-3xl">{s.value}</p>
                <p className="mt-1 text-[11px] font-semibold text-ink/50 sm:text-xs">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* POPULAR ROUTES */}
      <section id="routes" className="container scroll-mt-24 py-14 sm:py-16 lg:py-20">
        <SectionHeading
          eyebrow="Popular routes"
          title="Where are you headed next?"
          text="From misty hill-country escapes to southern surf breaks — pick a route and see today's departures."
        />
        <div className="no-scrollbar -mx-4 mt-7 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:mt-10 sm:grid sm:grid-cols-2 sm:gap-5 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3">
          {routeList.slice(0, 6).map((route) => (
            <Link
              key={route.id}
              href={`/buses?${new URLSearchParams({ from: route.origin, to: route.destination, date: tomorrow, passengers: '1' }).toString()}`}
              className="group relative min-w-[82%] snap-start overflow-hidden rounded-2xl border border-espresso-900/10 bg-white p-5 shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-royal-200 hover:shadow-lift sm:min-w-0 sm:p-6"
            >
              <div className="absolute -right-8 -top-8 h-28 w-28 rounded-full bg-royal-50 transition-transform duration-500 group-hover:scale-150" />
              <div className="relative flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-royal-700">
                <MapPin className="h-3.5 w-3.5" /> {route.distanceKm ? `${route.distanceKm} km` : 'Express route'}
              </div>
              <h3 className="relative mt-2.5 font-display text-xl font-semibold leading-tight text-ink sm:mt-3 sm:text-2xl">
                {route.origin} <span className="text-royal-400">→</span> {route.destination}
              </h3>
              <p className="relative mt-2 line-clamp-2 text-sm text-ink/55">{route.description ?? `A comfortable journey from ${route.origin} to ${route.destination}.`}</p>
              <div className="relative mt-5 flex items-center justify-between border-t border-dashed border-espresso-900/10 pt-4">
                <div className="flex items-center gap-3 text-xs font-semibold text-ink/55">
                  <span className="inline-flex items-center gap-1.5">
                    <Timer className="h-3.5 w-3.5 text-espresso-600" /> {formatDuration(route.estimatedMinutes)}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarClock className="h-3.5 w-3.5 text-espresso-600" /> Daily
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-[13px] font-bold text-royal-700 transition group-hover:gap-2">
                  View trips <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
            </Link>
          ))}
          {routeList.length === 0 ? (
            <p className="col-span-full rounded-2xl border border-dashed border-espresso-900/15 p-10 text-center text-sm text-ink/50">
              Routes are being prepared — start the API and seed script to populate trips.
            </p>
          ) : null}
        </div>
      </section>

      {/* EXPERIENCE PANEL */}
      <section className="container py-4 sm:py-6">
        <div className="relative overflow-hidden rounded-[28px] bg-royal-950 px-5 py-10 text-white sm:rounded-[32px] sm:px-10 sm:py-14 lg:px-16">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(650px_320px_at_85%_10%,rgba(132,78,185,0.55),transparent_65%),radial-gradient(500px_280px_at_5%_95%,rgba(217,164,65,0.22),transparent_60%)]" />
          <div className="relative grid items-center gap-9 lg:grid-cols-[1fr_0.9fr] lg:gap-12">
            <div>
              <Badge tone="dark" className="mb-5 gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-gold-300" /> The Bustix seat experience
              </Badge>
              <h2 className="heading-section text-white sm:text-[28px] lg:text-[34px]">
                Step inside before <span className="italic text-gold-300">you step on board.</span>
              </h2>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-white/65 sm:mt-5 sm:text-[15px]">
                Our seat maps are generated from the real geometry of every bus — window positions, aisle width, even the
                front-zone legroom. Spin the cabin in 3D or switch to the crisp 2D plan. Whatever you pick is exactly
                what you get.
              </p>
              <ul className="mt-6 space-y-3 sm:mt-7">
                {[
                  'True-to-bus interior with window, aisle and rear zones',
                  'Premium single seats highlighted on 2+1 luxury coaches',
                  'Live availability — seats lock the moment you continue',
                  'Synced 2D plan view for quick comparison',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-3 text-sm font-medium text-white/80">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gold-400/20 text-gold-300">
                      <BadgeCheck className="h-3.5 w-3.5" />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
              <div className="mt-7 flex flex-col gap-3 sm:mt-8 sm:flex-row sm:flex-wrap">
                <Link href="/buses">
                  <Button variant="gold" size="lg" className="w-full sm:w-auto">
                    Try it on a trip <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Link href="#fleet">
                  <Button variant="outline" size="lg" className="w-full border-white/20 bg-white/5 text-white hover:border-white/40 hover:bg-white/10 hover:text-white sm:w-auto">
                    Meet the fleet
                  </Button>
                </Link>
              </div>
            </div>

            <div className="relative">
              <div className="mx-auto max-w-[360px] rounded-[28px] border border-white/10 bg-white/[0.06] p-5 backdrop-blur">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.2em] text-white/50">
                  <span>Colombo → Kandy</span>
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-white/70">2 + 1 Luxury</span>
                </div>
                <div className="mt-4 rounded-2xl border border-white/10 bg-royal-900/60 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="rounded-lg bg-white/10 px-2 py-1 text-[10px] font-bold text-white/60">Driver</span>
                    <span className="text-[10px] font-bold uppercase tracking-widest text-white/35">Front</span>
                  </div>
                  <div className="grid grid-cols-[1fr_1fr_0.55fr_1fr] gap-1.5">
                    {Array.from({ length: 6 }).map((_, row) =>
                      [0, 1, 2, 3].map((col) => {
                        if (col === 2) return <div key={`${row}-${col}`} className="flex items-center justify-center text-[9px] font-bold text-white/20">{row + 1}</div>;
                        const idx = row * 3 + (col > 2 ? col - 1 : col);
                        const state = idx === 1 || idx === 7 ? 'selected' : idx === 4 ? 'held' : idx === 11 ? 'booked' : 'open';
                        return (
                          <div
                            key={`${row}-${col}`}
                            className={`flex h-11 flex-col items-center justify-center rounded-xl border text-[10px] font-extrabold ${
                              state === 'selected'
                                ? 'border-royal-300 bg-royal-500 text-white shadow-[0_8px_20px_-8px_rgba(132,78,185,0.9)]'
                                : state === 'held'
                                  ? 'border-amber-300/40 bg-amber-300/20 text-amber-200'
                                  : state === 'booked'
                                    ? 'border-white/5 bg-white/[0.04] text-white/25 line-through'
                                    : 'border-white/15 bg-white/[0.08] text-white/65'
                            }`}
                          >
                            {row + 1}
                            {col === 3 ? 'C' : col === 0 ? 'A' : 'B'}
                          </div>
                        );
                      }),
                    )}
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between text-[10px] font-semibold text-white/45">
                  <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-white/60" /> Available</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-royal-400" /> Selected</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-amber-300/60" /> Held</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-white/15" /> Booked</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FLEET */}
      <section id="fleet" className="container scroll-mt-24 py-14 sm:py-16 lg:py-20">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
          <SectionHeading
            eyebrow="Our fleet"
            title="Coaches built for the long road"
            text="Every Bustix bus is inspected, tracked and maintained to the highest standard."
          />
          <Link href="/buses" className="w-full shrink-0 sm:w-auto">
            <Button variant="outline" className="w-full sm:w-auto">
              Find a departure <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
        <div className="mt-8 grid gap-5 sm:mt-10 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
          {featuredBuses.map((bus) => (
            <BusCard key={bus.id} bus={bus} />
          ))}
        </div>
        {featuredBuses.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-dashed border-espresso-900/15 p-12 text-center text-sm text-ink/50">
            The fleet showcase will appear here once the API is running.
          </div>
        ) : null}
      </section>

      {/* HOW IT WORKS */}
      <section className="border-y border-espresso-900/10 bg-white/60 py-14 sm:py-16 lg:py-20">
        <div className="container">
          <SectionHeading
            eyebrow="How it works"
            title="Three simple steps to boarding"
            text="No phone calls, no counter queues, no guesswork about where you'll sit."
            align="center"
          />
          <div className="mt-8 grid gap-4 sm:mt-10 sm:gap-5 md:grid-cols-3 md:gap-6">
            {STEPS.map((step, i) => (
              <div key={step.title} className="relative rounded-2xl border border-espresso-900/10 bg-white p-5 shadow-card sm:p-7">
                <span className="absolute right-5 top-4 font-display text-4xl font-semibold text-royal-100 sm:text-5xl">{i + 1}</span>
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-royal-700 text-white shadow-glow">
                  <step.icon className="h-5 w-5" />
                </span>
                <h3 className="mt-5 text-lg font-bold text-ink">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink/60">{step.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section className="container py-14 sm:py-16 lg:py-20">
        <SectionHeading
          eyebrow="Why Bustix"
          title="Engineered for a calmer journey"
          text="The polish of a modern airline booking flow, tailored to Sri Lanka's intercity coaches."
        />
        <div className="mt-7 grid gap-4 sm:mt-10 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="group rounded-2xl border border-espresso-900/10 bg-white p-5 shadow-card transition duration-300 hover:-translate-y-0.5 hover:border-royal-200 hover:shadow-card-hover sm:p-6">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-espresso-50 text-espresso-700 transition group-hover:bg-royal-700 group-hover:text-white">
                <f.icon className="h-5 w-5" />
              </span>
              <h3 className="mt-4 text-[16px] font-bold text-ink">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink/60">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* TESTIMONIALS */}
      <section className="border-y border-espresso-900/10 bg-gradient-to-b from-white/70 to-cream py-14 sm:py-16 lg:py-20">
        <div className="container">
          <SectionHeading eyebrow="Traveller stories" title="Loved by island explorers" align="center" />
          <div className="mt-8 grid gap-4 sm:mt-10 sm:gap-5 md:grid-cols-3 md:gap-6">
            {TESTIMONIALS.map((t) => (
              <figure key={t.name} className="flex flex-col rounded-2xl border border-espresso-900/10 bg-white p-5 shadow-card sm:p-6 lg:p-7">
                <div className="flex gap-1 text-gold-400">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <span key={i} className="text-sm">★</span>
                  ))}
                </div>
                <blockquote className="mt-3 flex-1 text-[14px] leading-relaxed text-ink/75 sm:mt-4 sm:text-[15px]">“{t.quote}”</blockquote>
                <figcaption className="mt-6 flex items-center gap-3 border-t border-dashed border-espresso-900/10 pt-5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-royal-100 text-sm font-extrabold text-royal-800">
                    {t.name.split(' ').map((w) => w[0]).join('')}
                  </span>
                  <div>
                    <p className="text-sm font-bold text-ink">{t.name}</p>
                    <p className="text-xs text-ink/50">{t.role}</p>
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="container scroll-mt-24 py-14 sm:py-16 lg:py-20">
        <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <SectionHeading eyebrow="Good to know" title="Frequently asked questions" text="Everything about seat holds, payments, tickets and changes." />
            <div className="mt-6 rounded-2xl border border-espresso-900/10 bg-white p-5 shadow-card">
              <p className="text-sm font-bold text-ink">Still curious?</p>
              <p className="mt-1 text-sm text-ink/55">Our team replies within a few hours, every day.</p>
              <Link href="/contact" className="mt-4 inline-block">
                <Button variant="espresso" size="sm">
                  Talk to us <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>
          </div>
          <div className="rounded-2xl border border-espresso-900/10 bg-white px-4 shadow-card sm:px-8">
            <Accordion type="single" collapsible defaultValue="item-0">
              {FAQS.map((f, i) => (
                <AccordionItem key={f.q} value={`item-${i}`} className="last:border-0">
                  <AccordionTrigger>{f.q}</AccordionTrigger>
                  <AccordionContent>{f.a}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="container pb-4">
        <div className="relative overflow-hidden rounded-[28px] bg-espresso-900 px-5 py-10 text-center text-white sm:rounded-[32px] sm:px-10 sm:py-14 lg:px-14">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(500px_260px_at_15%_20%,rgba(217,164,65,0.28),transparent_60%),radial-gradient(600px_300px_at_90%_90%,rgba(132,78,185,0.4),transparent_60%)]" />
          <div className="relative mx-auto max-w-2xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-gold-300">Ready when you are</p>
            <h2 className="heading-section mt-3 text-white sm:text-[28px] lg:text-[34px]">
              The best seat on the bus is <span className="italic text-gold-300">still available.</span>
            </h2>
            <p className="mx-auto mt-4 max-w-lg text-sm leading-relaxed text-white/65">
              Search a route, step into the cabin and reserve your spot in under a minute.
            </p>
            <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row sm:flex-wrap">
              <Link href="/buses">
                <Button variant="gold" size="lg" className="w-full sm:w-auto">
                  Find buses <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link href="/register">
                <Button variant="outline" size="lg" className="w-full border-white/25 bg-white/5 text-white hover:border-white/50 hover:bg-white/10 hover:text-white sm:w-auto">
                  Create an account
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

