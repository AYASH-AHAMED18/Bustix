'use client';

import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellRing, CheckCheck, Info, PartyPopper, Ticket, TriangleAlert, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import type { NotificationDto } from '@bustix/shared-types';
import { api, apiErrorMessage } from '@/lib/api';
import { useNotificationSocket } from '@/lib/socket';
import { cn, formatDateTime, relativeTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { Skeleton } from '@/components/ui/skeleton';

interface NotificationList {
  items: NotificationDto[];
  unreadCount: number;
}

const ICONS: Record<string, React.ReactNode> = {
  BOOKING_CONFIRMED: <Ticket className="h-4 w-4" />,
  BOOKING_CANCELLED: <XCircle className="h-4 w-4" />,
  BOOKING_EXPIRING: <TriangleAlert className="h-4 w-4" />,
  PAYMENT_RECEIVED: <PartyPopper className="h-4 w-4" />,
  PAYMENT_FAILED: <XCircle className="h-4 w-4" />,
  REFUND_PROCESSED: <CheckCheck className="h-4 w-4" />,
  SCHEDULE_CANCELLED: <TriangleAlert className="h-4 w-4" />,
  TICKET_ISSUED: <Ticket className="h-4 w-4" />,
};

const TONE: Record<string, string> = {
  BOOKING_CANCELLED: 'bg-rose-50 text-rose-600',
  PAYMENT_FAILED: 'bg-rose-50 text-rose-600',
  SCHEDULE_CANCELLED: 'bg-amber-50 text-amber-600',
  BOOKING_EXPIRING: 'bg-amber-50 text-amber-600',
  PAYMENT_RECEIVED: 'bg-emerald-50 text-emerald-600',
  REFUND_PROCESSED: 'bg-emerald-50 text-emerald-600',
  BOOKING_CONFIRMED: 'bg-royal-50 text-royal-700',
  TICKET_ISSUED: 'bg-royal-50 text-royal-700',
};

export default function NotificationsPage() {
  const queryClient = useQueryClient();
  useNotificationSocket(() => {
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  });

  const query = useQuery({
    queryKey: ['notifications', 'page'],
    queryFn: () => api<NotificationList>('/notifications?pageSize=50'),
  });

  const markRead = useMutation({
    mutationFn: (id: string) => api(`/notifications/${id}/read`, { method: 'PATCH', body: {} }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (e) => toast.error(apiErrorMessage(e)),
  });

  const markAll = useMutation({
    mutationFn: () => api('/notifications/read-all', { method: 'POST', body: {} }),
    onSuccess: () => {
      toast.success('All notifications marked as read');
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (e) => toast.error(apiErrorMessage(e)),
  });

  const items = query.data?.items ?? [];
  const unread = query.data?.unreadCount ?? 0;

  return (
    <div className="bg-gradient-to-b from-royal-50/70 via-cream to-cream pb-20">
      <div className="container max-w-3xl pt-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="label-caps text-royal-700">Inbox</p>
            <h1 className="heading-page mt-2">Notifications</h1>
            <p className="mt-2 text-sm text-ink/55">
              {unread > 0 ? `You have ${unread} unread update${unread === 1 ? '' : 's'}.` : 'Booking updates and reminders appear here.'}
            </p>
          </div>
          <Button variant="outline" onClick={() => markAll.mutate()} loading={markAll.isPending} disabled={unread === 0}>
            <CheckCheck className="h-4 w-4" /> Mark all as read
          </Button>
        </div>

        <div className="mt-8 space-y-3">
          {query.isLoading ? (
            <>
              <Skeleton className="h-20 rounded-2xl" />
              <Skeleton className="h-20 rounded-2xl" />
              <Skeleton className="h-20 rounded-2xl" />
            </>
          ) : query.isError ? (
            <EmptyState
              icon={<XCircle />}
              title="Could not load notifications"
              description={apiErrorMessage(query.error)}
              action={<Button onClick={() => void query.refetch()}>Retry</Button>}
            />
          ) : items.length === 0 ? (
            <EmptyState
              icon={<Bell />}
              title="No notifications yet"
              description="We'll let you know when your booking is confirmed, payment is received, or a schedule changes."
              action={
                <Link href="/my-bookings">
                  <Button variant="outline">View my bookings</Button>
                </Link>
              }
            />
          ) : (
            items.map((n) => {
              const unreadItem = !n.readAt;
              return (
                <article
                  key={n.id}
                  className={cn(
                    'card flex items-start gap-4 p-4 transition sm:p-5',
                    unreadItem ? 'border-royal-200 bg-white shadow-lift' : 'bg-white/70',
                  )}
                >
                  <span className={cn('mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', TONE[n.type] ?? 'bg-royal-50 text-royal-700')}>
                    {ICONS[n.type] ?? <Info className="h-4 w-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className={cn('text-sm', unreadItem ? 'font-extrabold text-ink' : 'font-bold text-ink/75')}>{n.title}</h2>
                      {unreadItem ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-royal-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-royal-800">
                          <BellRing className="h-3 w-3" /> New
                        </span>
                      ) : null}
                      <span className="ml-auto text-[11px] font-semibold text-ink/40" title={formatDateTime(n.createdAt)}>
                        {relativeTime(n.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 text-[13px] leading-relaxed text-ink/60">{n.message}</p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-3">
                      {typeof n.data?.bookingId === 'string' ? (
                        <Link href={`/my-bookings/${n.data.bookingId}`} className="text-xs font-bold text-royal-700 hover:underline">
                          View booking
                        </Link>
                      ) : null}
                      {unreadItem ? (
                        <button
                          type="button"
                          onClick={() => markRead.mutate(n.id)}
                          className="text-xs font-bold text-ink/45 transition hover:text-royal-700"
                        >
                          Mark as read
                        </button>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
