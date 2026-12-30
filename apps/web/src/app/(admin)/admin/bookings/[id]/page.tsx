'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Mail,
  Phone,
  Ticket,
  User,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import type { BookingDto, TicketDto } from '@bustix/shared-types';
import { api, apiErrorMessage } from '@/lib/api';
import { downloadTicketPdf } from '@/lib/payment';
import {
  bookingStatusTone,
  formatDate,
  formatDateTime,
  formatDuration,
  formatLKR,
  formatTime,
  paymentStatusTone,
  statusLabel,
} from '@/lib/utils';
import { AdminPageHeader, TableScroll, TableShell } from '@/components/admin/admin-ui';
import { CancelBookingDialog } from '@/components/booking/cancel-booking-dialog';
import { TicketCard } from '@/components/booking/ticket-card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Alert, EmptyState } from '@/components/ui/feedback';
import { Skeleton } from '@/components/ui/skeleton';

export default function AdminBookingDetailPage({ params }: { params: { id: string } }) {
  const [cancelOpen, setCancelOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const query = useQuery({
    queryKey: ['booking', params.id],
    queryFn: () => api<BookingDto>(`/bookings/${params.id}`),
  });
  const booking = query.data;

  const ticketQuery = useQuery({
    queryKey: ['ticket', params.id],
    enabled: booking?.status === 'CONFIRMED',
    queryFn: () => api<TicketDto>(`/tickets/booking/${params.id}`),
    retry: 1,
  });

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-36 rounded-2xl" />
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-64 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (query.isError || !booking) {
    return (
      <EmptyState
        icon={<XCircle />}
        title="Booking not found"
        description={apiErrorMessage(query.error)}
        action={
          <Link href="/admin/bookings">
            <Button>Back to bookings</Button>
          </Link>
        }
      />
    );
  }

  const schedule = booking.schedule;
  const route = schedule?.route;
  const bus = schedule?.bus;
  const payment = booking.payment;
  const departMs = schedule ? new Date(schedule.departAt).getTime() : 0;
  const canCancel =
    schedule?.status === 'SCHEDULED' && departMs > Date.now() && (booking.status === 'PENDING' || booking.status === 'CONFIRMED');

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
    <div>
      <AdminPageHeader
        backHref="/admin/bookings"
        eyebrow="Booking detail"
        title={booking.reference}
        description={
          route ? `${route.origin} → ${route.destination} · ${formatDate(schedule?.departAt, 'long')}` : 'Reservation details and payment history'
        }
        actions={
          <>
            {booking.status === 'CONFIRMED' ? (
              <Button variant="espresso" size="sm" onClick={() => void download()} loading={downloading}>
                <Download className="h-4 w-4" /> Ticket PDF
              </Button>
            ) : null}
            {canCancel ? (
              <Button variant="danger" size="sm" onClick={() => setCancelOpen(true)}>
                Cancel booking
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-espresso-900/[0.08] bg-white p-5 shadow-[0_14px_34px_-24px_rgba(23,18,33,0.3)]">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/40">Status</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Badge tone={bookingStatusTone(booking.status)}>{statusLabel(booking.status)}</Badge>
            {payment ? <Badge tone={paymentStatusTone(payment.status)}>{payment.provider} · {statusLabel(payment.status)}</Badge> : null}
            {schedule?.status === 'CANCELLED' ? <Badge tone="danger">Schedule cancelled</Badge> : null}
          </div>
          <p className="mt-4 font-display text-4xl font-semibold leading-none text-royal-900">{formatLKR(booking.totalAmount, { decimals: true })}</p>
          <p className="mt-1.5 text-xs text-ink/45">
            {booking.passengers.length} passenger{booking.passengers.length === 1 ? '' : 's'} · Booked {formatDateTime(booking.createdAt)}
          </p>
          {booking.expiresAt && booking.status === 'PENDING' ? (
            <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">
              Hold expires {formatDateTime(booking.expiresAt)}
            </p>
          ) : null}
          {booking.cancellationReason ? (
            <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-800">
              <span className="font-bold">Cancellation reason:</span> {booking.cancellationReason}
            </p>
          ) : null}
        </div>

        <div className="rounded-2xl border border-espresso-900/[0.08] bg-white p-5 shadow-[0_14px_34px_-24px_rgba(23,18,33,0.3)]">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/40">Customer</p>
          <div className="mt-3 space-y-2.5 text-sm">
            <p className="flex items-center gap-2 font-bold text-ink">
              <User className="h-4 w-4 text-royal-500" /> {booking.user?.fullName ?? 'Guest'}
            </p>
            <p className="flex items-center gap-2 text-ink/60">
              <Mail className="h-4 w-4 text-royal-500" /> {booking.contactEmail}
            </p>
            <p className="flex items-center gap-2 text-ink/60">
              <Phone className="h-4 w-4 text-royal-500" /> {booking.contactPhone}
            </p>
            {booking.user ? (
              <Link href={`/admin/users?search=${encodeURIComponent(booking.user.email)}`} className="inline-block text-xs font-bold text-royal-700 hover:underline">
                View customer account →
              </Link>
            ) : null}
          </div>
        </div>

        <div className="rounded-2xl border border-espresso-900/[0.08] bg-white p-5 shadow-[0_14px_34px_-24px_rgba(23,18,33,0.3)]">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/40">Journey</p>
          {schedule && route ? (
            <div className="mt-3 space-y-2.5 text-sm">
              <p className="font-display text-xl font-semibold text-ink">{route.origin} → {route.destination}</p>
              <p className="flex items-center gap-2 text-ink/60">
                <CalendarDays className="h-4 w-4 text-royal-500" /> {formatDate(schedule.departAt, 'long')}
              </p>
              <p className="flex items-center gap-2 text-ink/60">
                <Clock className="h-4 w-4 text-royal-500" /> {formatTime(schedule.departAt)} → {formatTime(schedule.arriveAt)} ({formatDuration(schedule.durationMinutes)})
              </p>
              <p className="text-xs font-semibold text-ink/50">
                {bus?.name} · {bus?.registrationNumber}
              </p>
            </div>
          ) : (
            <p className="mt-3 text-sm text-ink/40">Schedule unavailable</p>
          )}
        </div>
      </div>

      {booking.status === 'CANCELLED' && booking.refundAmount > 0 ? (
        <Alert tone="info" className="mt-4">
          Refund of <strong>{formatLKR(booking.refundAmount, { decimals: true })}</strong> was initiated on cancellation
          {booking.cancelledAt ? ` (${formatDateTime(booking.cancelledAt)})` : ''}. Settle pending PayHere refunds from the Payments page.
        </Alert>
      ) : null}

      <div className="mt-5 grid gap-5 xl:grid-cols-[1.25fr_1fr]">
        <div className="space-y-5">
          <TableShell>
            <div className="border-b border-espresso-900/[0.07] px-5 py-4">
              <h2 className="font-display text-lg font-semibold text-ink">Passengers</h2>
            </div>
            <TableScroll>
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="bg-espresso-50/50 text-[10px] font-bold uppercase tracking-[0.12em] text-ink/40">
                  <tr>
                    <th className="px-5 py-2.5">Name</th>
                    <th className="px-4 py-2.5">Contact</th>
                    <th className="px-4 py-2.5">Seat</th>
                    <th className="px-4 py-2.5">ID</th>
                    <th className="px-5 py-2.5 text-right">Fare</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso-900/[0.06]">
                  {booking.passengers.map((p) => (
                    <tr key={p.id}>
                      <td className="px-5 py-3 font-bold text-ink">{p.fullName}</td>
                      <td className="px-4 py-3 text-xs text-ink/55">
                        <p>{p.email}</p>
                        <p>{p.phone}</p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone="royal" className="font-mono">{p.seatNumber}</Badge>
                        <p className="mt-1 text-[10px] uppercase text-ink/40">{p.seatCategory}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-ink/55">{p.nicPassport || '—'}</td>
                      <td className="px-5 py-3 text-right font-semibold text-ink">{formatLKR(p.price, { decimals: true })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          </TableShell>

          {booking.status === 'CONFIRMED' ? (
            <TicketCard booking={booking} ticket={ticketQuery.data ?? booking.ticket ?? null} showDownload={false} />
          ) : null}
        </div>

        <div className="space-y-5">
          <div className="rounded-2xl border border-espresso-900/[0.08] bg-white p-5 shadow-[0_14px_34px_-24px_rgba(23,18,33,0.3)]">
            <h2 className="font-display text-lg font-semibold text-ink">Payment breakdown</h2>
            <div className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between text-ink/60"><span>Seats subtotal</span><span className="font-semibold text-ink">{formatLKR(booking.subtotal, { decimals: true })}</span></div>
              {booking.discountAmount > 0 ? <div className="flex justify-between text-emerald-700"><span>Route discount</span><span className="font-semibold">− {formatLKR(booking.discountAmount, { decimals: true })}</span></div> : null}
              {booking.surchargeAmount > 0 ? <div className="flex justify-between text-espresso-700"><span>Seasonal surcharge</span><span className="font-semibold">+ {formatLKR(booking.surchargeAmount, { decimals: true })}</span></div> : null}
              {booking.promoDiscount > 0 ? <div className="flex justify-between text-emerald-700"><span>Promo {booking.promoCode}</span><span className="font-semibold">− {formatLKR(booking.promoDiscount, { decimals: true })}</span></div> : null}
              <div className="flex justify-between text-ink/60"><span>Booking fee</span><span className="font-semibold text-ink">{formatLKR(booking.bookingFee, { decimals: true })}</span></div>
              <div className="flex items-center justify-between border-t border-espresso-900/10 pt-2.5">
                <span className="font-bold text-ink">Total</span>
                <span className="font-display text-2xl font-semibold text-royal-900">{formatLKR(booking.totalAmount, { decimals: true })}</span>
              </div>
              {booking.refundAmount > 0 ? (
                <div className="flex justify-between text-rose-700"><span>Refunded</span><span className="font-semibold">{formatLKR(booking.refundAmount, { decimals: true })}</span></div>
              ) : null}
            </div>

            {payment ? (
              <div className="mt-4 space-y-2 rounded-xl bg-espresso-50/70 px-4 py-3 text-xs text-ink/60">
                <p className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5"><CreditCard className="h-3.5 w-3.5 text-royal-600" /> Provider</span>
                  <span className="font-bold text-ink">{payment.provider}</span>
                </p>
                {payment.paidAt ? (
                  <p className="flex items-center justify-between"><span>Paid at</span><span className="font-semibold text-ink">{formatDateTime(payment.paidAt)}</span></p>
                ) : null}
                {payment.providerRef ? (
                  <p className="flex items-center justify-between gap-3"><span>Reference</span><span className="truncate font-mono text-[11px] text-ink">{payment.providerRef}</span></p>
                ) : null}
                {payment.failureReason ? <p className="text-rose-700">{payment.failureReason}</p> : null}
                <Link href="/admin/payments" className="inline-block pt-1 text-[11px] font-bold text-royal-700 hover:underline">
                  Open payments desk →
                </Link>
              </div>
            ) : null}
          </div>

          <div className="rounded-2xl border border-espresso-900/[0.08] bg-white p-5 shadow-[0_14px_34px_-24px_rgba(23,18,33,0.3)]">
            <h2 className="font-display text-lg font-semibold text-ink">Timeline</h2>
            <ol className="mt-3 space-y-3.5 text-sm">
              <TimelineRow label="Booking created" at={booking.createdAt} />
              {payment ? <TimelineRow label={`Payment initiated (${payment.provider})`} at={payment.createdAt} /> : null}
              {payment?.paidAt ? <TimelineRow label="Payment received" at={payment.paidAt} tone="success" /> : null}
              {booking.confirmedAt ? <TimelineRow label="Booking confirmed" at={booking.confirmedAt} tone="success" /> : null}
              {booking.cancelledAt ? (
                <TimelineRow label={`Cancelled${booking.cancellationReason ? ` — ${booking.cancellationReason}` : ''}`} at={booking.cancelledAt} tone="danger" />
              ) : null}
              {booking.ticket ? <TimelineRow label={`Ticket issued (${booking.ticket.ticketNumber})`} at={booking.ticket.issuedAt} tone="success" /> : null}
            </ol>
          </div>
        </div>
      </div>

      <CancelBookingDialog
        bookingId={booking.id}
        reference={booking.reference}
        refundAmount={booking.totalAmount}
        mode="admin"
        open={cancelOpen}
        onOpenChange={setCancelOpen}
      />
    </div>
  );
}

function TimelineRow({ label, at, tone }: { label: string; at: string; tone?: 'success' | 'danger' }) {
  return (
    <li className="flex items-start gap-3">
      <span
        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
          tone === 'success' ? 'bg-emerald-50 text-emerald-600' : tone === 'danger' ? 'bg-rose-50 text-rose-600' : 'bg-royal-50 text-royal-700'
        }`}
      >
        {tone === 'success' ? <CheckCircle2 className="h-3.5 w-3.5" /> : tone === 'danger' ? <XCircle className="h-3.5 w-3.5" /> : <Ticket className="h-3.5 w-3.5" />}
      </span>
      <div>
        <p className="font-semibold text-ink">{label}</p>
        <p className="text-xs text-ink/45">{formatDateTime(at)}</p>
      </div>
    </li>
  );
}
