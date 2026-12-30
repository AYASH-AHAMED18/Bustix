'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, Menu, Ticket } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSession } from '@/hooks/use-session';
import { Logo } from '@/components/layout/logo';
import { NotificationsBell } from '@/components/layout/notifications-bell';
import { UserMenu } from '@/components/layout/user-menu';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

const NAV = [
  { href: '/', label: 'Home' },
  { href: '/buses', label: 'Find buses' },
  { href: '/find-booking', label: 'Find booking' },
  { href: '/about', label: 'About' },
  { href: '/contact', label: 'Contact' },
];

export function SiteHeader() {
  const pathname = usePathname();
  const { user, isAuthenticated, isLoading } = useSession();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => setOpen(false), [pathname]);

  const isAuthRoute = ['/login', '/register', '/forgot-password', '/reset-password'].some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );

  const isStaff = user && ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF'].includes(user.role);

  if (isAuthRoute) return null;

  return (
    <header
      className={cn(
        'sticky top-0 z-40 w-full transition-all duration-300',
        scrolled ? 'border-b border-espresso-900/10 bg-cream/85 backdrop-blur-xl' : 'bg-transparent',
      )}
    >
      <div className="container flex h-16 items-center justify-between gap-3 lg:h-[72px]">
        <Logo />

        <nav className="hidden items-center gap-1 lg:flex">
          {NAV.map((item) => {
            const active = item.href === '/' ? pathname === '/' : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-semibold transition',
                  active ? 'bg-royal-50 text-royal-800' : 'text-ink/65 hover:bg-espresso-900/[0.05] hover:text-ink',
                )}
              >
                {item.label}
              </Link>
            );
          })}
          {isAuthenticated ? (
            <Link
              href="/my-bookings"
              className={cn(
                'inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-semibold transition',
                pathname.startsWith('/my-bookings')
                  ? 'bg-royal-50 text-royal-800'
                  : 'text-ink/65 hover:bg-espresso-900/[0.05] hover:text-ink',
              )}
            >
              <Ticket className="h-4 w-4" /> My bookings
            </Link>
          ) : null}
        </nav>

        <div className="flex items-center gap-2">
          {isAuthenticated ? (
            <>
              <NotificationsBell />
              <UserMenu />
            </>
          ) : !isLoading ? (
            <>
              <Link href="/login" className="hidden sm:block">
                <Button variant="ghost" size="sm">
                  Sign in
                </Button>
              </Link>
              <Link href="/register" className="hidden sm:block">
                <Button size="sm">Create account</Button>
              </Link>
            </>
          ) : (
            <div className="h-10 w-10 animate-pulse rounded-full bg-espresso-900/[0.06]" aria-hidden="true" />
          )}

          <button
            type="button"
            aria-label="Open navigation menu"
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-controls="mobile-nav"
            onClick={() => setOpen(true)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-ink/70 transition hover:bg-espresso-900/[0.06] active:scale-95 lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          id="mobile-nav"
          aria-describedby={undefined}
          className="left-auto right-2 top-2 flex h-[calc(100dvh-1rem)] w-[min(90vw,360px)] max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-2xl p-0 sm:right-4 sm:top-4 sm:h-[calc(100dvh-2rem)]"
        >
          <div className="flex items-center justify-between border-b border-espresso-900/10 px-5 py-4">
            <DialogTitle className="sr-only">Navigation</DialogTitle>
            <Logo />
          </div>
          <div className="flex flex-1 flex-col gap-1 overflow-y-auto p-4">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                aria-current={(item.href === '/' ? pathname === '/' : pathname === item.href || pathname.startsWith(`${item.href}/`)) ? 'page' : undefined}
                className={cn(
                  'flex min-h-[48px] items-center rounded-xl px-4 text-[15px] font-semibold transition',
                  (item.href === '/' ? pathname === '/' : pathname.startsWith(item.href))
                    ? 'bg-royal-50 text-royal-800'
                    : 'text-ink/75 hover:bg-espresso-900/[0.05]',
                )}
              >
                {item.label}
              </Link>
            ))}
            {isAuthenticated ? (
              <>
                <Link
                  href="/my-bookings"
                  onClick={() => setOpen(false)}
                  className="flex min-h-[48px] items-center gap-2 rounded-xl px-4 text-[15px] font-semibold text-ink/75 hover:bg-espresso-900/[0.05]"
                >
                  <Ticket className="h-4 w-4" /> My bookings
                </Link>
                <Link
                  href="/profile"
                  onClick={() => setOpen(false)}
                  className="flex min-h-[48px] items-center rounded-xl px-4 text-[15px] font-semibold text-ink/75 hover:bg-espresso-900/[0.05]"
                >
                  Profile & security
                </Link>
                {isStaff ? (
                  <Link
                    href="/admin"
                    onClick={() => setOpen(false)}
                    className="flex min-h-[48px] items-center gap-2 rounded-xl px-4 text-[15px] font-semibold text-ink/75 hover:bg-espresso-900/[0.05]"
                  >
                    <LayoutDashboard className="h-4 w-4" /> Admin dashboard
                  </Link>
                ) : null}
              </>
            ) : null}
          </div>
          {!isAuthenticated ? (
            <div className="grid grid-cols-2 gap-2 border-t border-espresso-900/10 p-4">
              <Link href="/login" onClick={() => setOpen(false)}>
                <Button variant="outline" className="h-11 w-full">
                  Sign in
                </Button>
              </Link>
              <Link href="/register" onClick={() => setOpen(false)}>
                <Button className="h-11 w-full">Sign up</Button>
              </Link>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </header>
  );
}
