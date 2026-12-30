import Link from 'next/link';
import { BadgeCheck, QrCode, ShieldCheck, Sparkles } from 'lucide-react';
import { Logo } from '@/components/layout/logo';

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="grid min-h-[100dvh] lg:grid-cols-[1.05fr_0.95fr]">
      <div className="relative flex flex-col px-5 py-6 sm:px-10 lg:px-16">
        <div className="flex items-center justify-between">
          <Logo />
          <Link href="/" className="inline-flex min-h-[44px] items-center text-sm font-semibold text-ink/55 transition hover:text-royal-700">
            ← Back to site
          </Link>
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-8 sm:py-12">
          <div className="animate-fade-up">
            <h1 className="heading-page">{title}</h1>
            <p className="mt-3 text-sm leading-relaxed text-ink/60 sm:text-[15px]">{subtitle}</p>
            <div className="mt-7 sm:mt-8">{children}</div>
            {footer ? <div className="mt-7 text-center text-sm text-ink/55">{footer}</div> : null}
          </div>
        </div>
        <p className="pb-2 text-center text-xs text-ink/35 lg:text-left">© {new Date().getFullYear()} Bustix (Pvt) Ltd.</p>
      </div>

      <div className="relative hidden overflow-hidden bg-royal-950 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(700px_380px_at_80%_10%,rgba(132,78,185,0.55),transparent_65%),radial-gradient(520px_320px_at_10%_95%,rgba(217,164,65,0.22),transparent_60%)]" />
        <div className="pointer-events-none absolute inset-0 bg-grid opacity-[0.12]" />
        <div className="relative p-14">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-gold-300">
            <Sparkles className="h-3.5 w-3.5" /> The island, seat by seat
          </span>
          <h2 className="mt-8 max-w-md font-display text-5xl font-semibold leading-[1.08]">
            Travel Sri Lanka with <span className="italic text-gold-300">your favourite seat</span> secured.
          </h2>
          <p className="mt-5 max-w-sm text-[15px] leading-relaxed text-white/60">
            Join thousands of travellers who pick their exact seat in 3D, pay securely and board with a QR e-ticket.
          </p>
        </div>

        <div className="relative mx-14 mb-10 rounded-[28px] border border-white/10 bg-white/[0.06] p-6 backdrop-blur-xl">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.2em] text-white/45">
            <span>Colombo → Kandy</span>
            <span className="rounded-full bg-gold-400 px-2.5 py-1 text-[10px] font-extrabold text-espresso-950">Luxury · 2+1</span>
          </div>
          <p className="mt-4 font-display text-2xl font-semibold">The hill country, in comfort.</p>
          <div className="mt-6 grid grid-cols-3 gap-3">
            {[
              { icon: BadgeCheck, label: 'Instant e-ticket' },
              { icon: ShieldCheck, label: 'Secure payment' },
              { icon: QrCode, label: 'QR boarding' },
            ].map((item) => (
              <div key={item.label} className="rounded-2xl border border-white/10 bg-white/[0.05] p-4">
                <item.icon className="h-5 w-5 text-gold-300" />
                <p className="mt-3 text-xs font-semibold leading-snug text-white/70">{item.label}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="relative px-14 pb-10 text-xs text-white/35">
          “The 3D cabin view is such a delight — I booked in under a minute.” — Sachini, Colombo
        </div>
      </div>
    </div>
  );
}
