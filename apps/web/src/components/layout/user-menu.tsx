'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown, LayoutDashboard, LogOut, Ticket, User as UserIcon } from 'lucide-react';
import { toast } from 'sonner';
import { useLogout, useSession } from '@/hooks/use-session';
import { initials, ROLE_LABELS_FALLBACK } from '@/lib/user-utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/overlays';

export function UserMenu({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
  const { user } = useSession();
  const logout = useLogout();
  const router = useRouter();
  if (!user) return null;

  const isStaff = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF'].includes(user.role);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-1.5 py-1 pr-2.5 text-sm font-semibold transition ${
            tone === 'light'
              ? 'border-espresso-900/10 bg-white text-ink hover:border-royal-200 hover:bg-royal-50/60'
              : 'border-white/15 bg-white/10 text-white hover:bg-white/15'
          }`}
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-royal-700 text-[11px] font-extrabold text-white">
            {initials(user.fullName)}
          </span>
          <span className="hidden max-w-[110px] truncate sm:block">{user.fullName.split(' ')[0]}</span>
          <ChevronDown className="h-3.5 w-3.5 opacity-50" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>
          <span className="block truncate text-[13px] font-bold normal-case tracking-normal text-ink">{user.fullName}</span>
          <span className="block truncate text-[11px] font-medium normal-case tracking-normal text-ink/50">{user.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/my-bookings">
            <Ticket /> My bookings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/profile">
            <UserIcon /> Profile & security
          </Link>
        </DropdownMenuItem>
        {isStaff ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/admin">
                <LayoutDashboard /> Admin dashboard
              </Link>
            </DropdownMenuItem>
          </>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="text-rose-600 focus:bg-rose-50 focus:text-rose-700"
          onSelect={(e) => {
            e.preventDefault();
            void logout().then(() => toast.success('Signed out'));
          }}
        >
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function roleLabel(role: string) {
  return ROLE_LABELS_FALLBACK[role] ?? role;
}
