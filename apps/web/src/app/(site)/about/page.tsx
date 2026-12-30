import Link from 'next/link';
import { ArrowRight, Compass, HeartHandshake, Leaf, ShieldCheck, Sparkles, Timer } from 'lucide-react';
import { Button } from '@/components/ui/button';

export const metadata = { title: 'About' };

const VALUES = [
  {
    icon: Compass,
    title: 'Clarity at every step',
    text: 'Real seat geometry, transparent fares and fees shown before you pay. No surprises at the boarding gate.',
  },
  {
    icon: ShieldCheck,
    title: 'Reliability by engineering',
    text: 'Atomic seat locking, signed payments and automatic refunds mean the seat you booked is the seat you board.',
  },
  {
    icon: HeartHandshake,
    title: 'Sri Lankan hospitality',
    text: 'From our Colombo support desk to the crew on board, we treat every passenger like a guest in our home.',
  },
  {
    icon: Leaf,
    title: 'Smarter, fuller coaches',
    text: 'Better occupancy planning means fewer near-empty buses on the road and a lighter footprint for the island.',
  },
];

const MILESTONES = [
  { year: '2021', title: 'A simple idea', text: 'Three friends stuck at Pettah bus stand asked: why can’t booking a seat be as nice as booking a flight?' },
  { year: '2023', title: 'The cabin goes 3D', text: 'We rebuilt our seat maps from real bus dimensions so travellers could explore the interior before booking.' },
  { year: '2025', title: 'Six routes, one island', text: 'Bustix now connects Colombo with Kandy, Galle, Jaffna, Anuradhapura, Negombo and the hill country.' },
  { year: '2026', title: 'Built for every operator', text: 'Our scheduling, pricing and reporting suite helps operators run safer, fuller and more punctual services.' },
];

export default function AboutPage() {
  return (
    <>
      <section className="relative overflow-hidden border-b border-espresso-900/10 bg-hero-radial">
        <div className="pointer-events-none absolute inset-0 bg-grid opacity-60" />
        <div className="container relative py-12 text-center sm:py-20 lg:py-28">
          <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-royal-700">About Bustix</p>
          <h1 className="heading-hero mx-auto mt-4 max-w-3xl">
            We believe the journey should feel as good as the <span className="italic text-gradient-royal">destination.</span>
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-ink/60 sm:mt-6 sm:text-base">
            Bustix is a Sri Lankan travel technology company reimagining intercity bus travel — pairing premium coaches with
            a booking experience that is transparent, reliable and genuinely delightful.
          </p>
          <div className="mt-7 flex flex-col items-stretch justify-center gap-3 xs:flex-row xs:flex-wrap sm:mt-9">
            <Link href="/buses" className="w-full xs:w-auto">
              <Button variant="espresso" size="lg" className="w-full">
                Find your next trip <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link href="/contact" className="w-full xs:w-auto">
              <Button variant="outline" size="lg" className="w-full">
                Talk to our team
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <section className="container grid grid-cols-2 gap-3 py-10 sm:gap-4 sm:py-14 lg:grid-cols-4">
        {[
          { v: '6', l: 'Curated island routes' },
          { v: '100+', l: 'Departures every week' },
          { v: '12k+', l: 'Travellers carried' },
          { v: '4.9/5', l: 'Average trip rating' },
        ].map((s) => (
          <div key={s.l} className="rounded-2xl border border-espresso-900/10 bg-white p-4 text-center shadow-card sm:p-6">
            <p className="font-display text-[28px] font-semibold text-royal-900 sm:text-4xl">{s.v}</p>
            <p className="mt-1.5 text-xs font-semibold text-ink/50">{s.l}</p>
          </div>
        ))}
      </section>

      <section className="container grid gap-9 py-12 sm:py-14 lg:grid-cols-2 lg:items-center lg:gap-12">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-royal-700">Our story</p>
          <h2 className="heading-section mt-3">From a crowded bus stand to a calmer way to travel.</h2>
          <div className="mt-4 space-y-3.5 text-sm leading-relaxed text-ink/65 sm:mt-5 sm:space-y-4 sm:text-[15px]">
            <p>
              Sri Lanka&apos;s intercity buses move millions of people every month, yet booking a seat still often means a
              phone call, a cash deposit or an early-morning gamble at the stand. We knew the coaches could be
              comfortable — the booking experience should be too.
            </p>
            <p>
              So we started with the hardest part: making seat availability truthful. Our platform locks seats inside
              serialisable database transactions, releases abandoned holds automatically and streams changes to every
              open seat map in real time. When you see a seat, it&apos;s really yours to take.
            </p>
            <p>
              Today Bustix operates a modern fleet across six flagship routes and provides operators with scheduling,
              dynamic pricing, payments and reporting tools — all built in Sri Lanka, for Sri Lanka.
            </p>
          </div>
        </div>
        <div className="relative">
          <div className="rounded-[24px] bg-royal-gradient p-6 text-white shadow-lift sm:rounded-[28px] sm:p-8">
            <Sparkles className="h-7 w-7 text-gold-300" />
            <blockquote className="mt-4 font-display text-xl font-semibold leading-snug sm:mt-5 sm:text-2xl lg:text-3xl">
              “The best seat on the bus shouldn&apos;t be a lottery. It should be a choice.”
            </blockquote>
            <p className="mt-6 text-sm text-white/60">— The Bustix founding team, Colombo</p>
            <div className="mt-8 grid grid-cols-3 gap-3 border-t border-white/15 pt-6">
              {[
                { icon: Timer, label: '10 min seat holds' },
                { icon: ShieldCheck, label: 'Signed payments' },
                { icon: Compass, label: '3D cabin view' },
              ].map((i) => (
                <div key={i.label} className="rounded-xl bg-white/10 p-3">
                  <i.icon className="h-4 w-4 text-gold-300" />
                  <p className="mt-2 text-[11px] font-semibold text-white/75">{i.label}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="border-y border-espresso-900/10 bg-white/60 py-12 sm:py-16">
        <div className="container">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-royal-700">What we stand for</p>
            <h2 className="heading-section mt-3">Values that ride with every booking</h2>
          </div>
          <div className="mt-7 grid gap-4 sm:mt-10 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
            {VALUES.map((v) => (
              <div key={v.title} className="rounded-2xl border border-espresso-900/10 bg-white p-5 shadow-card sm:p-6">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-royal-50 text-royal-700">
                  <v.icon className="h-5 w-5" />
                </span>
                <h3 className="mt-4 text-[15px] font-bold text-ink">{v.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink/60">{v.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="container py-12 sm:py-16">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-royal-700">Milestones</p>
          <h2 className="heading-section mt-3">A short ride so far</h2>
        </div>
        <div className="mt-7 grid gap-4 sm:mt-10 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
          {MILESTONES.map((m) => (
            <div key={m.year} className="rounded-2xl border border-espresso-900/10 bg-white p-5 shadow-card sm:p-6">
              <p className="font-display text-3xl font-semibold text-royal-200">{m.year}</p>
              <h3 className="mt-2 text-[15px] font-bold text-ink">{m.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink/60">{m.text}</p>
            </div>
          ))}
        </div>
        <div className="mt-10 rounded-[24px] bg-espresso-900 px-5 py-10 text-center text-white sm:mt-14 sm:rounded-[28px] sm:px-14 sm:py-12">
          <h2 className="font-display text-2xl font-semibold sm:text-3xl lg:text-4xl">Have a route or partnership in mind?</h2>
          <p className="mx-auto mt-3 max-w-xl text-sm text-white/60">
            We work with coach owners and operators across the island. Let&apos;s put your fleet on the Bustix platform.
          </p>
          <Link href="/contact" className="mt-6 inline-block w-full xs:w-auto">
            <Button variant="gold" className="w-full xs:w-auto">
              Contact the team <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </section>
    </>
  );
}
