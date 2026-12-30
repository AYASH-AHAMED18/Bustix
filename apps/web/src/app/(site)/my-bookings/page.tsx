'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BusFront,
  CalendarDays,
  Clock,
  Download,
  MapPin,
  Plus,
  Search,
  Ticket,
  Users,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import type { BookingDto } from '@bustix/shared-types';
import { apiPage } from '@/lib/api';
import { downloadTicketPdf } from '@/lib/payment';
import { bookingStatusTone, formatDate, formatDuration, formatLKR, formatTime, statusLabel } from '@/lib/utils';
import { PayNowButton } from '@/components/booking/pay-now-button';
import { CancelBookingDialog } from '@/components/booking/cancel-booking-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';

type StatusTab = 'ALL' | 'CONFIRMED' | 'PENDING' | 'CANCELLED';

const TABS: { value: StatusTab; label: string }[] = [
  { value: 'ALL', label: 'All bookings' },
  { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'PENDING', label: 'Awaiting payment' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

export default function MyBookingsPage() {
  const [tab, setTab] = useState<StatusTab>('ALL');
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
  }, [tab]);

  const params = useMemo(() => {
    const p = new URLSearchParams({ page: String(page), pageSize: '6' });
    if (tab !== 'ALL') p.set('status', tab);
    if (search) p.set('search', search);
    return p.toString();
  }, [page, tab, search]);

  const query = useQuery({
    queryKey: ['bookings', params],
    queryFn: () => apiPage<BookingDto>(`/bookings?${params}`),
    refetchInterval: (q) => (q.state.data?.items.some((b) => b.status === 'PENDING') ? 20_000 : false),
  });

  const bookings = query.data?.items ?? [];
  const meta = query.data?.meta;

  return (
    <div className="bg-gradient-to-b from-royal-50/70 via-cream to-cream pb-16 sm:pb-20">
      <div className="container max-w-6xl pt-6 sm:pt-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-5">
          <div>
            <p className="label-caps text-royal-700">My journeys</p>
            <h1 className="heading-page mt-2">My bookings</h1>
            <p className="mt-2 max-w-lg text-sm leading-relaxed text-ink/55">
              Track upcoming trips, manage payments, download your e-tickets and cancel when plans change.
            </p>
          </div>
          <Link href="/buses" className="w-full sm:w-auto">
            <Button size="lg" className="w-full sm:w-auto">
              <Plus className="h-4 w-4" /> Book a new trip
            </Button>
          </Link>
        </div>

        <div className="mt-6 flex flex-col gap-3 sm:mt-8 sm:flex-row sm:items-center sm:justify-between">
          <Tabs value={tab} onValueChange={(v) => setTab(v as StatusTab)}>
            <TabsList>
              {TABS.map((t) => (
                <TabsTrigger key={t.value} value={t.value}>
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search reference, city…"
              className="pl-10"
              aria-label="Search bookings"
            />
          </div>
        </div>

        <div className="mt-6 space-y-4">
          {query.isLoading ? (
            <>
              <Skeleton className="h-44 rounded-2xl" />
              <Skeleton className="h-44 rounded-2xl" />
              <Skeleton className="h-44 rounded-2xl" />
            </>
          ) : query.isError ? (
            <EmptyState
              icon={<XCircle />}
              title="Could not load your bookings"
              description="Something went wrong while fetching your trips. Please try again."
              action={
                <Button onClick={() => void query.refetch()} loading={query.isFetching}>
                  Retry
                </Button>
              }
            />
          ) : bookings.length === 0 ? (
            <EmptyState
              icon={<Ticket />}
              title={search ? 'No bookings match your search' : 'No bookings yet'}
              description={
                search
                  ? 'Try a different reference, passenger name or route.'
                  : 'When you book a seat on Bustix, your trip and e-ticket will appear here.'
              }
              action={
                search ? (
                  <Button variant="outline" onClick={() => setSearchInput('')}>
                    Clear search
                  </Button>
                ) : (
                  <Link href="/buses">
                    <Button>
                      Find buses <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                )
              }
            />
          ) : (
            bookings.map((b) => <BookingRow key={b.id} booking={b} />)
          )}
        </div>

        {meta && meta.totalPages > 1 ? (
          <div className="mt-8 flex items-center justify-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            {Array.from({ length: meta.totalPages }, (_, i) => i + 1).map((n) => (
              <Button
                key={n}
                variant={n === page ? 'default' : 'outline'}
                size="sm"
                className="w-9 px-0"
                onClick={() => setPage(n)}
              >
                {n}
              </Button>
            ))}
            <Button variant="outline" size="sm" disabled={page >= meta.totalPages} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function BookingRow({ booking }: { booking: BookingDto }) {
  const [cancelOpen, setCancelOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const schedule = booking.schedule;
  const route = schedule?.route;
  const bus = schedule?.bus;
  const departMs = schedule ? new Date(schedule.departAt).getTime() : 0;
  const departed = departMs > 0 && departMs <= Date.now();
  const canCancel =
    schedule?.status === 'SCHEDULED' &&
    !departed &&
    (booking.status === 'PENDING' || booking.status === 'CONFIRMED');
  const canPay = booking.status === 'PENDING' && !!booking.expiresAt && new Date(booking.expiresAt).getTime() > Date.now();
  const ticketReady = booking.status === 'CONFIRMED';

  const download = async () => {
    setDownloading(true);
    try {
      await downloadTicketPdf(booking.id, `bustix-${booking.reference}.pdf`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Unable to download ticket');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <article className="card-surface relative overflow-hidden p-0">
      <div className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-royal-600 via-royal-400 to-gold-400" />
      <div className="p-4 pl-5 sm:p-6 sm:pl-7">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          {/* journey info */}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={bookingStatusTone(booking.status)}>{statusLabel(booking.status)}</Badge>
              {booking.payment ? (
                <Badge tone={booking.payment.status === 'SUCCESS' ? 'success' : booking.payment.status === 'FAILED' ? 'danger' : 'warning'}>
                  {booking.payment.provider} · {statusLabel(booking.payment.status)}
                </Badge>
              ) : null}
              {schedule?.status === 'CANCELLED' ? <Badge tone="danger">Schedule cancelled</Badge> : null}
            </div>

            <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="break-words font-display text-xl font-semibold leading-tight text-ink sm:text-2xl">
                {route ? (
                  <>
                    {route.origin} <span className="text-royal-400">→</span> {route.destination}
                  </>
                ) : (
                  'Bus journey'
                )}
              </h2>
              <span className="font-mono text-xs font-bold tracking-wider text-ink/40">{booking.reference}</span>
            </div>

            {schedule ? (
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-ink/60">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="h-4 w-4 text-royal-500" /> {formatDate(schedule.departAt, 'weekday')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-royal-500" /> {formatTime(schedule.departAt)} → {formatTime(schedule.arriveAt)}
                  <span className="text-ink/35">({formatDuration(schedule.durationMinutes)})</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <BusFront className="h-4 w-4 text-royal-500" /> {bus?.name ?? 'Bustix coach'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-royal-500" /> Seats{' '}
                  <span className="font-bold text-ink">{booking.passengers.map((p) => p.seatNumber).sort().join(', ')}</span>
                </span>
              </div>
            ) : null}

            {booking.status === 'PENDING' && booking.expiresAt ? (
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
                <Clock className="h-3.5 w-3.5" /> Pay before {formatTime(booking.expiresAt)} to keep these seats
              </p>
            ) : null}
            {booking.status === 'CANCELLED' ? (
              <p className="mt-3 text-xs font-semibold text-rose-700">
                Cancelled {booking.cancelledAt ? formatDate(booking.cancelledAt) : ''}
                {booking.refundAmount > 0 ? ` · Refund ${formatLKR(booking.refundAmount)}` : ''}
              </p>
            ) : null}
          </div>

          {/* amount + actions */}
          <div className="flex shrink-0 flex-col items-start gap-3 lg:items-end">
            <div className="lg:text-right">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/40">Total paid</p>
              <p className="font-display text-3xl font-semibold leading-tight text-royal-900">
                {formatLKR(booking.totalAmount, { decimals: true })}
              </p>
              <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-ink/45">
                <Users className="h-3.5 w-3.5" /> {booking.passengers.length} passenger{booking.passengers.length === 1 ? '' : 's'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 [&_button]:min-h-[44px]">
              <Link href={`/my-bookings/${booking.id}`}>
                <Button variant="outline" size="sm">
                  View details
                </Button>
              </Link>
              {canPay ? <PayNowButton booking={booking} size="sm" /> : null}
              {ticketReady ? (
                <Button variant="espresso" size="sm" onClick={() => void download()} loading={downloading}>
                  <Download className="h-4 w-4" /> Ticket
                </Button>
              ) : null}
              {canCancel ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                  onClick={() => setCancelOpen(true)}
                >
                  Cancel
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <CancelBookingDialog
        bookingId={booking.id}
        reference={booking.reference}
        refundAmount={booking.totalAmount}
        open={cancelOpen}
        onOpenChange={setCancelOpen}
      />
    </article>
  );
}
