'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  BusFront,
  CalendarDays,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  MapPin,
  ReceiptText,
  ShieldCheck,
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
import { TicketCard } from '@/components/booking/ticket-card';
import { PayNowButton } from '@/components/booking/pay-now-button';
import { CancelBookingDialog } from '@/components/booking/cancel-booking-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Alert, EmptyState } from '@/components/ui/feedback';
import { Skeleton } from '@/components/ui/skeleton';

export default function MyBookingDetailPage({ params }: { params: { bookingId: string } }) {
  const [cancelOpen, setCancelOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const query = useQuery({
    queryKey: ['booking', params.bookingId],
    queryFn: () => api<BookingDto>(`/bookings/${params.bookingId}`),
    refetchInterval: (q) => (q.state.data?.status === 'PENDING' ? 5000 : false),
  });

  const booking = query.data;
  const ticketQuery = useQuery({
    queryKey: ['ticket', params.bookingId],
    enabled: booking?.status === 'CONFIRMED',
    queryFn: () => api<TicketDto>(`/tickets/booking/${params.bookingId}`),
    retry: 2,
  });

  if (query.isLoading) {
    return (
      <div className="container max-w-5xl space-y-5 py-10">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-36 rounded-3xl" />
        <div className="grid gap-5 lg:grid-cols-2">
          <Skeleton className="h-72 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (query.isError || !booking) {
    return (
      <div className="container max-w-lg py-20">
        <EmptyState
          icon={<XCircle />}
          title="Booking not found"
          description={apiErrorMessage(query.error) || 'This booking may have been removed or belongs to another account.'}
          action={
            <Link href="/my-bookings">
              <Button>Back to my bookings</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const schedule = booking.schedule;
  const route = schedule?.route;
  const bus = schedule?.bus;
  const payment = booking.payment;
  const departMs = schedule ? new Date(schedule.departAt).getTime() : 0;
  const departed = departMs > 0 && departMs <= Date.now();
  const canCancel =
    schedule?.status === 'SCHEDULED' && !departed && (booking.status === 'PENDING' || booking.status === 'CONFIRMED');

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

  const timeline = [
    { label: 'Booking created', at: booking.createdAt, done: true },
    {
      label: 'Payment initiated',
      at: payment?.createdAt ?? null,
      done: !!payment,
    },
    {
      label: booking.status === 'CANCELLED' ? 'Booking cancelled' : 'Payment confirmed',
      at: booking.status === 'CANCELLED' ? booking.cancelledAt : booking.confirmedAt,
      done: booking.status === 'CONFIRMED' || booking.status === 'CANCELLED',
      tone: booking.status === 'CANCELLED' ? 'danger' : 'success',
    },
  ];

  return (
    <div className="bg-gradient-to-b from-royal-50/70 via-cream to-cream pb-20">
      <div className="container max-w-5xl pt-8">
        <Link href="/my-bookings" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink/55 transition hover:text-royal-800">
          <ArrowLeft className="h-4 w-4" /> All bookings
        </Link>

        {/* header */}
        <div className="card-surface mt-4 overflow-hidden p-0">
          <div className="relative overflow-hidden bg-royal-gradient px-6 py-7 text-white sm:px-8">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(420px_220px_at_90%_0%,rgba(255,255,255,0.2),transparent_70%)]" />
            <div className="relative flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="dark">{statusLabel(booking.status)}</Badge>
                  {payment ? <Badge tone="dark">{payment.provider}</Badge> : null}
                  {schedule?.status === 'CANCELLED' ? <Badge tone="danger">Schedule cancelled</Badge> : null}
                </div>
                <h1 className="mt-3 break-words font-display text-2xl font-semibold leading-tight sm:text-3xl lg:text-4xl">
                  {route ? (
                    <>
                      {route.origin} <span className="text-gold-300">→</span> {route.destination}
                    </>
                  ) : (
                    'Bus journey'
                  )}
                </h1>
                {schedule ? (
                  <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/70">
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarDays className="h-4 w-4 text-gold-300" /> {formatDate(schedule.departAt, 'long')}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-4 w-4 text-gold-300" /> {formatTime(schedule.departAt)} → {formatTime(schedule.arriveAt)}
                    </span>
                  </p>
                ) : null}
                <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 font-mono text-xs font-bold tracking-wider text-gold-200">
                  <Ticket className="h-3.5 w-3.5" /> {booking.reference}
                </p>
              </div>
              <div className="shrink-0 sm:text-right">
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/50">Total amount</p>
                <p className="mt-1 font-display text-4xl font-semibold text-gold-300">{formatLKR(booking.totalAmount, { decimals: true })}</p>
                <p className="mt-1 text-xs text-white/55">{booking.passengers.length} passenger{booking.passengers.length === 1 ? '' : 's'}</p>
              </div>
            </div>

            <div className="relative mt-6 flex flex-wrap gap-2.5">
              {booking.status === 'PENDING' && booking.expiresAt && new Date(booking.expiresAt).getTime() > Date.now() ? (
                <PayNowButton booking={booking} variant="gold" />
              ) : null}
              {booking.status === 'CONFIRMED' ? (
                <Button variant="gold" onClick={() => void download()} loading={downloading}>
                  <Download className="h-4 w-4" /> Download ticket PDF
                </Button>
              ) : null}
              {canCancel ? (
                <Button
                  variant="outline"
                  className="border-white/25 bg-white/10 text-white hover:border-rose-300/50 hover:bg-rose-500/15 hover:text-rose-50"
                  onClick={() => setCancelOpen(true)}
                >
                  Cancel booking
                </Button>
              ) : null}
            </div>
          </div>

          {booking.status === 'CANCELLED' ? (
            <div className="p-8">
              <Alert tone="danger" title="This booking was cancelled">
                {booking.cancellationReason ? `Reason: ${booking.cancellationReason}. ` : ''}
                {booking.cancelledAt ? `Cancelled on ${formatDateTime(booking.cancelledAt)}. ` : ''}
                {booking.refundAmount > 0
                  ? `A refund of ${formatLKR(booking.refundAmount, { decimals: true })} has been initiated to your original payment method.`
                  : 'No refundable amount applies to this booking.'}
              </Alert>
            </div>
          ) : null}

          {booking.status === 'EXPIRED' ? (
            <div className="p-8">
              <Alert tone="warning" title="Seat hold expired">
                Your seats were released because payment wasn&apos;t completed in time. You can book again from the search page.
              </Alert>
            </div>
          ) : null}
        </div>

        {booking.status === 'CONFIRMED' ? (
          <div className="mt-6 animate-fade-up">
            <TicketCard booking={booking} ticket={ticketQuery.data ?? booking.ticket ?? null} showDownload={false} />
          </div>
        ) : null}

        <div className="mt-6 grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="space-y-5">
            {/* journey */}
            <section className="card-surface p-6">
              <p className="label-caps">Journey details</p>
              {schedule && route ? (
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <InfoRow icon={<MapPin />} label="Route" value={`${route.origin} → ${route.destination}`} sub={route.name} />
                  <InfoRow
                    icon={<CalendarDays />}
                    label="Date"
                    value={formatDate(schedule.departAt, 'long')}
                    sub={`Departs ${formatTime(schedule.departAt)} · Arrives ${formatTime(schedule.arriveAt)}`}
                  />
                  <InfoRow
                    icon={<Clock />}
                    label="Duration"
                    value={formatDuration(schedule.durationMinutes)}
                    sub={`Boarding closes 15 minutes before departure`}
                  />
                  <InfoRow
                    icon={<BusFront />}
                    label="Bus"
                    value={bus?.name ?? 'Bustix coach'}
                    sub={bus?.registrationNumber ?? undefined}
                  />
                </div>
              ) : (
                <p className="mt-3 text-sm text-ink/50">Schedule details are no longer available.</p>
              )}
              {schedule?.notes ? (
                <p className="mt-4 rounded-xl bg-royal-50/70 px-4 py-3 text-xs leading-relaxed text-royal-900">
                  <span className="font-bold">Operator note:</span> {schedule.notes}
                </p>
              ) : null}
            </section>

            {/* passengers */}
            <section className="card-surface p-6">
              <div className="flex items-center justify-between">
                <p className="label-caps">Passengers</p>
                <span className="text-xs font-semibold text-ink/45">{booking.passengers.length} traveller{booking.passengers.length === 1 ? '' : 's'}</span>
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-espresso-900/10 text-[10px] font-bold uppercase tracking-[0.14em] text-ink/40">
                      <th className="pb-2.5 pr-3">Passenger</th>
                      <th className="pb-2.5 pr-3">Seat</th>
                      <th className="pb-2.5 pr-3">ID document</th>
                      <th className="pb-2.5 text-right">Fare</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-espresso-900/[0.06]">
                    {booking.passengers.map((p) => (
                      <tr key={p.id}>
                        <td className="py-3 pr-3">
                          <p className="font-bold text-ink">{p.fullName}</p>
                          <p className="text-xs text-ink/45">
                            {p.email}
                            {p.phone ? ` · ${p.phone}` : ''}
                          </p>
                        </td>
                        <td className="py-3 pr-3">
                          <Badge tone="royal" className="font-mono">
                            {p.seatNumber}
                          </Badge>
                          <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-ink/40">{p.seatCategory.replace('_', ' ')}</p>
                        </td>
                        <td className="py-3 pr-3 font-mono text-xs text-ink/60">{p.nicPassport || '—'}</td>
                        <td className="py-3 text-right font-semibold text-ink">{formatLKR(p.price, { decimals: true })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <div className="space-y-5">
            {/* payment summary */}
            <section className="card-surface p-6">
              <div className="flex items-center justify-between">
                <p className="label-caps">Payment summary</p>
                {payment ? <Badge tone={paymentStatusTone(payment.status)}>{statusLabel(payment.status)}</Badge> : null}
              </div>
              <div className="mt-4 space-y-2 text-sm">
                <Row label="Seats subtotal" value={formatLKR(booking.subtotal, { decimals: true })} />
                {booking.discountAmount > 0 ? <Row label="Route discount" value={`− ${formatLKR(booking.discountAmount, { decimals: true })}`} tone="green" /> : null}
                {booking.surchargeAmount > 0 ? <Row label="Seasonal surcharge" value={`+ ${formatLKR(booking.surchargeAmount, { decimals: true })}`} tone="brown" /> : null}
                {booking.promoDiscount > 0 ? (
                  <Row label={`Promo (${booking.promoCode})`} value={`− ${formatLKR(booking.promoDiscount, { decimals: true })}`} tone="green" />
                ) : null}
                <Row label="Booking fee" value={formatLKR(booking.bookingFee, { decimals: true })} />
                <div className="mt-1 flex items-center justify-between border-t border-espresso-900/10 pt-3">
                  <span className="font-bold text-ink">Total</span>
                  <span className="font-display text-2xl font-semibold text-royal-900">{formatLKR(booking.totalAmount, { decimals: true })}</span>
                </div>
                {booking.refundAmount > 0 ? (
                  <div className="mt-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
                    Refund initiated: {formatLKR(booking.refundAmount, { decimals: true })}
                  </div>
                ) : null}
              </div>

              {payment ? (
                <div className="mt-4 space-y-2 rounded-xl bg-espresso-50/70 px-4 py-3 text-xs text-ink/60">
                  <p className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5">
                      <CreditCard className="h-3.5 w-3.5 text-royal-600" /> Method
                    </span>
                    <span className="font-bold text-ink">{payment.provider}</span>
                  </p>
                  {payment.paidAt ? (
                    <p className="flex items-center justify-between">
                      <span>Paid at</span>
                      <span className="font-semibold text-ink">{formatDateTime(payment.paidAt)}</span>
                    </p>
                  ) : null}
                  {payment.providerRef ? (
                    <p className="flex items-center justify-between gap-3">
                      <span>Reference</span>
                      <span className="truncate font-mono text-[11px] text-ink">{payment.providerRef}</span>
                    </p>
                  ) : null}
                  {payment.failureReason ? <p className="text-rose-700">Failure: {payment.failureReason}</p> : null}
                </div>
              ) : null}
            </section>

            {/* timeline */}
            <section className="card-surface p-6">
              <p className="label-caps">Activity</p>
              <ol className="mt-4 space-y-4">
                {timeline.map((step, i) => (
                  <li key={i} className="relative flex gap-3 pl-0.5">
                    {i < timeline.length - 1 ? (
                      <span className="absolute left-[9px] top-5 h-[calc(100%-4px)] w-px bg-espresso-900/10" />
                    ) : null}
                    <span
                      className={`relative z-10 mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 ${
                        step.done
                          ? step.tone === 'danger'
                            ? 'border-rose-500 bg-rose-50 text-rose-600'
                            : 'border-emerald-500 bg-emerald-50 text-emerald-600'
                          : 'border-espresso-900/15 bg-white text-transparent'
                      }`}
                    >
                      {step.done ? (
                        step.tone === 'danger' ? (
                          <XCircle className="h-3 w-3" />
                        ) : (
                          <CheckCircle2 className="h-3 w-3" />
                        )
                      ) : null}
                    </span>
                    <div className="min-w-0">
                      <p className={`text-sm font-bold ${step.done ? 'text-ink' : 'text-ink/45'}`}>{step.label}</p>
                      <p className="text-xs text-ink/45">{step.at ? formatDateTime(step.at) : 'Waiting…'}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <div className="mt-5 flex items-start gap-2 rounded-xl bg-royal-50/70 px-3.5 py-3 text-[11px] leading-relaxed text-royal-900/75">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-royal-600" />
                <span>Need help with this booking? Contact support and quote reference {booking.reference}.</span>
              </div>
            </section>

            <section className="card-surface p-6">
              <p className="label-caps">Contact details</p>
              <div className="mt-3 space-y-2 text-sm text-ink/65">
                <p className="flex items-center gap-2">
                  <User className="h-4 w-4 text-royal-500" /> {booking.user?.fullName ?? 'Account holder'}
                </p>
                <p className="flex items-center gap-2">
                  <ReceiptText className="h-4 w-4 text-royal-500" /> {booking.contactEmail}
                </p>
                <p className="flex items-center gap-2">
                  <Ticket className="h-4 w-4 text-royal-500" /> {booking.contactPhone}
                </p>
              </div>
            </section>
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
    </div>
  );
}

function InfoRow({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub?: string }) {
  return (
    <div className="flex items-start gap-3 rounded-xl bg-espresso-50/60 px-4 py-3.5">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-royal-700 shadow-sm [&_svg]:h-4 [&_svg]:w-4">
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink/40">{label}</p>
        <p className="mt-0.5 text-sm font-bold text-ink">{value}</p>
        {sub ? <p className="mt-0.5 text-xs text-ink/50">{sub}</p> : null}
      </div>
    </div>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone?: 'green' | 'brown' }) {
  return (
    <div className="flex justify-between">
      <span className="text-ink/60">{label}</span>
      <span className={tone === 'green' ? 'font-semibold text-emerald-700' : tone === 'brown' ? 'font-semibold text-espresso-700' : 'font-semibold text-ink'}>
        {value}
      </span>
    </div>
  );
}
