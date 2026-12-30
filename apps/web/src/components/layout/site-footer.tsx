'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Facebook, Instagram, Mail, MapPin, Phone, Twitter } from 'lucide-react';
import { Logo } from '@/components/layout/logo';

const COLUMNS = [
  {
    title: 'Travel',
    links: [
      { label: 'Find buses', href: '/buses' },
      { label: 'My bookings', href: '/my-bookings' },
      { label: 'Find a booking', href: '/find-booking' },
      { label: 'Popular routes', href: '/#routes' },
      { label: 'Our fleet', href: '/#fleet' },
    ],
  },
  {
    title: 'Company',
    links: [
      { label: 'About Bustix', href: '/about' },
      { label: 'Contact us', href: '/contact' },
      { label: 'FAQs', href: '/#faq' },
      { label: 'Staff sign in', href: '/login?next=/admin' },
    ],
  },
];

export function SiteFooter() {
  const pathname = usePathname();
  if (['/login', '/register', '/forgot-password', '/reset-password'].some((route) => pathname === route || pathname.startsWith(`${route}/`))) {
    return null;
  }
  return (
    <footer className="relative mt-14 overflow-hidden bg-royal-950 text-white sm:mt-20">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(700px_300px_at_10%_0%,rgba(132,78,185,0.35),transparent_60%),radial-gradient(600px_300px_at_95%_100%,rgba(217,164,65,0.16),transparent_60%)]" />
      <div className="container relative py-10 sm:py-12 lg:py-14">
        <div className="grid grid-cols-2 gap-x-6 gap-y-9 lg:grid-cols-[1.4fr_1fr_1fr_1.2fr] lg:gap-10">
          <div className="col-span-2 lg:col-span-1">
            <Logo variant="dark" />
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/60 sm:mt-5">
              Sri Lanka&apos;s premium intercity bus booking platform. Choose your seat in an immersive 3D cabin, pay
              securely and travel in comfort from the hill country to the coast.
            </p>
            <div className="mt-5 flex gap-2" aria-hidden="true">
              {[Facebook, Instagram, Twitter].map((Icon, i) => (
                <span
                  key={i}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06] text-white/70"
                >
                  <Icon className="h-4 w-4" />
                </span>
              ))}
            </div>
          </div>

          {COLUMNS.map((col) => (
            <div key={col.title}>
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold-300/90">{col.title}</p>
              <ul className="mt-2 sm:mt-3">
                {col.links.map((l) => (
                  <li key={l.label}>
                    <Link
                      href={l.href}
                      className="-mx-2 inline-flex min-h-[44px] items-center rounded-lg px-2 text-sm text-white/65 transition hover:bg-white/[0.06] hover:text-white"
                    >
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          <div className="col-span-2 lg:col-span-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold-300/90">Get in touch</p>
            <ul className="mt-3 space-y-2.5 text-sm text-white/65 sm:mt-4 sm:space-y-3">
              <li className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-white/40" />
                <span className="max-w-xs">Bustix Central Station, 42 Galle Road, Colombo 03, Sri Lanka</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Phone className="h-4 w-4 shrink-0 text-white/40" />
                <a href="tel:+94112345678" className="inline-flex min-h-[36px] items-center hover:text-white">+94 11 234 5678</a>
              </li>
              <li className="flex items-center gap-2.5">
                <Mail className="h-4 w-4 shrink-0 text-white/40" />
                <a href="mailto:support@bustix.lk" className="inline-flex min-h-[36px] items-center hover:text-white">support@bustix.lk</a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-9 flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-5 text-center text-[11px] text-white/45 sm:mt-12 sm:flex-row sm:gap-4 sm:pt-6 sm:text-left sm:text-xs">
          <p>© {new Date().getFullYear()} Bustix (Pvt) Ltd. All rights reserved.</p>
          <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
            <span>Secure payments by PayHere</span>
            <span className="h-1 w-1 rounded-full bg-white/25" aria-hidden="true" />
            <span>Built for Sri Lanka</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
