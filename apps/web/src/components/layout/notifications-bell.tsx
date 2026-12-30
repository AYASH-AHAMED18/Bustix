'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { Bell, BellRing, CheckCheck, CreditCard, Ticket, XCircle } from 'lucide-react';
import type { NotificationDto } from '@bustix/shared-types';
import { api } from '@/lib/api';
import { cn, relativeTime } from '@/lib/utils';
import { useNotificationSocket } from '@/lib/socket';
import { useSession } from '@/hooks/use-session';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/overlays';

interface NotificationList {
  items: NotificationDto[];
  unreadCount: number;
}

function typeIcon(type: NotificationDto['type']) {
  switch (type) {
    case 'BOOKING_CONFIRMED':
    case 'PAYMENT_SUCCESS':
      return <Ticket className="h-4 w-4 text-emerald-600" />;
    case 'PAYMENT_FAILED':
    case 'BOOKING_CANCELLED':
    case 'BOOKING_EXPIRED':
      return <XCircle className="h-4 w-4 text-rose-500" />;
    case 'REFUND_PROCESSED':
      return <CreditCard className="h-4 w-4 text-sky-600" />;
    default:
      return <BellRing className="h-4 w-4 text-royal-600" />;
  }
}

function notificationHref(n: NotificationDto): string | null {
  const data = n.data ?? {};
  const bookingId = typeof data.bookingId === 'string' ? data.bookingId : null;
  if (bookingId && n.type !== 'JOURNEY_REMINDER') return `/my-bookings/${bookingId}`;
  if (bookingId && n.type === 'JOURNEY_REMINDER') return `/my-bookings/${bookingId}`;
  return null;
}

export function NotificationsBell({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
  const { isAuthenticated } = useSession();
  const queryClient = useQueryClient();
  const queryKey = ['notifications'];

  const { data } = useQuery({
    queryKey,
    enabled: isAuthenticated,
    refetchInterval: 60_000,
    queryFn: () => api<NotificationList>('/notifications'),
  });

  useNotificationSocket(
    () => {
      queryClient.invalidateQueries({ queryKey });
    },
    isAuthenticated,
  );

  const markRead = useMutation({
    mutationFn: (id: string) => api(`/notifications/${id}/read`, { method: 'PATCH', body: {} }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });

  const markAll = useMutation({
    mutationFn: () => api('/notifications/read-all', { method: 'POST', body: {} }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });

  if (!isAuthenticated) return null;
  const items = data?.items ?? [];
  const unread = data?.unreadCount ?? 0;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Notifications${unread ? ` (${unread} unread)` : ''}`}
          className={cn(
            'relative inline-flex h-11 w-11 items-center justify-center rounded-xl transition',
            tone === 'light'
              ? 'text-ink/65 hover:bg-espresso-900/[0.06] hover:text-ink'
              : 'text-white/70 hover:bg-white/10 hover:text-white',
          )}
        >
          <Bell className="h-[18px] w-[18px]" />
          {unread > 0 ? (
            <span className="absolute right-1.5 top-1.5 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-gold-400 px-1 text-[9px] font-extrabold text-espresso-950 ring-2 ring-cream">
              {unread > 9 ? '9+' : unread}
            </span>
          ) : null}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[min(92vw,380px)] p-0">
        <div className="flex items-center justify-between border-b border-espresso-900/10 px-4 py-3">
          <div>
            <p className="text-sm font-bold text-ink">Notifications</p>
            <p className="text-xs text-ink/50">{unread > 0 ? `${unread} unread update${unread > 1 ? 's' : ''}` : 'You are all caught up'}</p>
          </div>
          {unread > 0 ? (
            <button
              type="button"
              onClick={() => markAll.mutate()}
              disabled={markAll.isPending}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-royal-700 hover:bg-royal-50"
            >
              <CheckCheck className="h-3.5 w-3.5" /> Mark all read
            </button>
          ) : null}
        </div>
        <div className="max-h-[420px] overflow-y-auto scrollbar-thin">
          {items.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-ink/50">No notifications yet.</div>
          ) : (
            items.map((n) => {
              const href = notificationHref(n);
              const body = (
                <div
                  className={cn(
                    'flex gap-3 px-4 py-3 transition hover:bg-royal-50/50',
                    !n.readAt && 'bg-royal-50/30',
                  )}
                  onClick={() => {
                    if (!n.readAt) markRead.mutate(n.id);
                  }}
                >
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white shadow-sm ring-1 ring-espresso-900/10">
                    {typeIcon(n.type)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className={cn('text-[13px] leading-snug', n.readAt ? 'font-medium text-ink/75' : 'font-bold text-ink')}>
                        {n.title}
                      </p>
                      {!n.readAt ? <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-royal-500" /> : null}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-ink/55">{n.message}</p>
                    <p className="mt-1 text-[10.5px] font-medium uppercase tracking-wide text-ink/35">{relativeTime(n.createdAt)}</p>
                  </div>
                </div>
              );
              return href ? (
                <Link key={n.id} href={href} className="block border-b border-espresso-900/[0.06] last:border-0">
                  {body}
                </Link>
              ) : (
                <div key={n.id} className="border-b border-espresso-900/[0.06] last:border-0">
                  {body}
                </div>
              );
            })
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
