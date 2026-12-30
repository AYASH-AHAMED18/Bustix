'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  BarChart3,
  Bell,
  BusFront,
  CalendarClock,
  CreditCard,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Mail,
  Map,
  Menu,
  Percent,
  ScanLine,
  Settings,
  ShieldCheck,
  Ticket,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import type { RoleName, UserDto } from '@bustix/shared-types';
import { useLogout } from '@/hooks/use-session';
import { cn } from '@/lib/utils';
import { LogoMark } from '@/components/layout/logo';
import { NotificationsBell } from '@/components/layout/notifications-bell';
import { initials } from '@/lib/user-utils';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: RoleName[];
  exact?: boolean;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const ALL: RoleName[] = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF'];
const MGMT: RoleName[] = ['SUPER_ADMIN', 'ADMIN', 'MANAGER'];
const PRIV: RoleName[] = ['SUPER_ADMIN', 'ADMIN'];

const NAV: NavGroup[] = [
  {
    title: 'Overview',
    items: [
      { href: '/admin', label: 'Dashboard', icon: LayoutDashboard, roles: ALL, exact: true },
      { href: '/admin/reports', label: 'Reports & analytics', icon: BarChart3, roles: MGMT },
    ],
  },
  {
    title: 'Operations',
    items: [
      { href: '/admin/bookings', label: 'Bookings', icon: Ticket, roles: ALL },
      { href: '/admin/payments', label: 'Payments', icon: CreditCard, roles: ALL },
      { href: '/admin/verify', label: 'Ticket verification', icon: ScanLine, roles: ALL },
      { href: '/admin/schedules', label: 'Schedules', icon: CalendarClock, roles: ALL },
      { href: '/admin/contact-messages', label: 'Contact messages', icon: Mail, roles: ALL },
    ],
  },
  {
    title: 'Fleet & network',
    items: [
      { href: '/admin/buses', label: 'Buses', icon: BusFront, roles: ALL },
      { href: '/admin/routes', label: 'Routes', icon: Map, roles: ALL },
      { href: '/admin/pricing', label: 'Pricing & promos', icon: Percent, roles: MGMT },
    ],
  },
  {
    title: 'Administration',
    items: [
      { href: '/admin/users', label: 'Users & roles', icon: Users, roles: PRIV },
      { href: '/admin/audit-logs', label: 'Audit logs', icon: Activity, roles: PRIV },
      { href: '/admin/settings', label: 'Settings', icon: Settings, roles: MGMT },
    ],
  },
];

const ROLE_LABEL: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Administrator',
  MANAGER: 'Manager',
  BOOKING_STAFF: 'Booking Staff',
  CUSTOMER: 'Customer',
};

export function AdminShell({ user, children }: { user: UserDto; children: React.ReactNode }) {
  const pathname = usePathname();
  const logout = useLogout();
  const [mobileOpen, setMobileOpen] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!mobileOpen) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
      previousFocus?.focus?.();
    };
  }, [mobileOpen]);

  const groups = NAV.map((g) => ({
    ...g,
    items: g.items.filter((i) => i.roles.includes(user.role)),
  })).filter((g) => g.items.length > 0);

  const isActive = (item: NavItem) =>
    item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);

  const currentLabel =
    groups.flatMap((g) => g.items).find((i) => isActive(i))?.label ?? 'Admin console';

  const sidebar = (
    <div className="flex h-full flex-col bg-[#1d0e30] text-white">
      <div className="flex items-center justify-between px-5 pb-4 pt-5">
        <Link href="/admin" className="flex items-center gap-2.5" onClick={() => setMobileOpen(false)}>
          <LogoMark className="h-9 w-9" />
          <span className="flex flex-col leading-none">
            <span className="font-display text-xl font-bold tracking-tight">Bustix</span>
            <span className="mt-0.5 text-[9px] font-bold uppercase tracking-[0.22em] text-gold-300">Admin console</span>
          </span>
        </Link>
        <button
          ref={closeBtnRef}
          type="button"
          onClick={() => setMobileOpen(false)}
          className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-white/60 transition hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav aria-label="Admin navigation" className="scrollbar-thin flex-1 overflow-y-auto overscroll-contain px-3 pb-4">
        {groups.map((group) => (
          <div key={group.title} className="mb-5">
            <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-white/30">{group.title}</p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = isActive(item);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        'group flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-semibold transition',
                        active
                          ? 'bg-gradient-to-r from-royal-500/90 to-royal-400/60 text-white shadow-[0_8px_20px_-10px_rgba(132,78,185,0.9)]'
                          : 'text-white/60 hover:bg-white/[0.06] hover:text-white',
                      )}
                    >
                      <item.icon className={cn('h-[18px] w-[18px] shrink-0', active ? 'text-gold-300' : 'text-white/45 group-hover:text-white/80')} />
                      <span className="truncate">{item.label}</span>
                      {active ? <span className="ml-auto h-1.5 w-1.5 rounded-full bg-gold-300" /> : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        <div className="mx-3 mt-2 rounded-2xl border border-white/10 bg-white/[0.05] p-3.5">
          <p className="flex items-center gap-1.5 text-[11px] font-bold text-white/80">
            <ShieldCheck className="h-3.5 w-3.5 text-gold-300" /> Signed in as
          </p>
          <p className="mt-1.5 truncate text-[13px] font-bold text-white">{user.fullName}</p>
          <p className="text-[11px] text-white/45">{ROLE_LABEL[user.role] ?? user.role}</p>
          <div className="mt-3 flex gap-2">
            <Link
              href="/"
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/[0.08] px-2 py-2 text-[11px] font-bold text-white/80 transition hover:bg-white/15 hover:text-white"
            >
              <ExternalLink className="h-3 w-3" /> Site
            </Link>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/[0.08] px-2 py-2 text-[11px] font-bold text-white/80 transition hover:bg-rose-500/25 hover:text-rose-100"
            >
              <LogOut className="h-3 w-3" /> Sign out
            </button>
          </div>
        </div>
      </nav>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f6f3ee]">
      {/* desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[264px] lg:block">{sidebar}</aside>

      {/* mobile drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation overlay"
            className="absolute inset-0 bg-royal-950/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside
            id="admin-mobile-nav"
            role="dialog"
            aria-modal="true"
            aria-label="Admin navigation"
            className="absolute inset-y-0 left-0 w-[280px] max-w-[85vw] shadow-2xl"
          >
            {sidebar}
          </aside>
        </div>
      ) : null}

      <div className="lg:pl-[264px]">
        {/* top bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-espresso-900/[0.07] bg-[#f6f3ee]/85 px-3 backdrop-blur-xl sm:h-16 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              aria-haspopup="dialog"
              aria-expanded={mobileOpen}
              aria-controls="admin-mobile-nav"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-espresso-900/10 bg-white text-ink/70 shadow-sm transition hover:text-royal-800 active:scale-95 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="hidden text-[10px] font-bold uppercase tracking-[0.2em] text-ink/35 sm:block">Bustix admin</p>
              <p className="truncate text-sm font-extrabold text-ink">{currentLabel}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link
              href="/notifications"
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-espresso-900/10 bg-white text-ink/60 shadow-sm transition hover:text-royal-800"
              aria-label="Notifications"
            >
              <Bell className="h-[18px] w-[18px]" />
            </Link>
            <div className="hidden items-center gap-2.5 rounded-xl border border-espresso-900/10 bg-white py-1.5 pl-1.5 pr-3 shadow-sm sm:flex">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-royal-gradient text-[11px] font-bold text-white">
                {initials(user.fullName)}
              </span>
              <div className="leading-tight">
                <p className="max-w-[140px] truncate text-xs font-bold text-ink">{user.fullName}</p>
                <p className="text-[10px] font-semibold text-ink/40">{ROLE_LABEL[user.role] ?? user.role}</p>
              </div>
            </div>
          </div>
        </header>

        <main className="px-3 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
