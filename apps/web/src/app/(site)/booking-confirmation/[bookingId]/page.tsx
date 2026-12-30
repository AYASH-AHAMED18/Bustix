'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  Landmark,
  MapPin,
  Search,
  ShieldCheck,
  Ticket,
  Users,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import type { BookingDto, TicketDto } from '@bustix/shared-types';
import { api, apiErrorMessage } from '@/lib/api';
import { bookingAccessHeaders } from '@/lib/guest';
import { downloadTicketPdf } from '@/lib/payment';
import { formatDate, formatDuration, formatLKR, formatTime, paymentStatusTone } from '@/lib/utils';
import { TicketCard } from '@/components/booking/ticket-card';
import { PayNowButton } from '@/components/booking/pay-now-button';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/feedback';
import { Skeleton } from '@/components/ui/skeleton';

export default function BookingConfirmationPage({ params }: { params: { bookingId: string } }) {
  const router = useRouter();
  const [downloading, setDownloading] = useState(false);

  const bookingQuery = useQuery({
    queryKey: ['booking', params.bookingId],
    queryFn: () => api<BookingDto>(`/bookings/${params.bookingId}`, { headers: bookingAccessHeaders(params.bookingId) }),
    refetchInterval: (q) => {
      const b = q.state.data;
      if (!b) return false;
      if (b.status === 'PENDING' && b.expiresAt && new Date(b.expiresAt).getTime() > Date.now()) return 2500;
      return false;
    },
  });

  const booking = bookingQuery.data;
  const ticketQuery = useQuery({
    queryKey: ['ticket', params.bookingId],
    enabled: booking?.status === 'CONFIRMED',
    queryFn: () => api<TicketDto>(`/tickets/booking/${params.bookingId}`, { headers: bookingAccessHeaders(params.bookingId) }),
    retry: 2,
  });

  if (bookingQuery.isLoading) {
    return (
      <div className="container max-w-4xl space-y-5 py-12">
        <Skeleton className="mx-auto h-8 w-64" />
        <Skeleton className="mx-auto h-4 w-80" />
        <Skeleton className="h-[420px] w-full rounded-[26px]" />
      </div>
    );
  }

  if (bookingQuery.isError || !booking) {
    return (
      <div className="container max-w-lg py-20 text-center">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-rose-50 text-rose-600">
          <XCircle className="h-8 w-8" />
        </span>
        <h1 className="heading-page mt-5">We couldn&apos;t find that booking</h1>
        <p className="mt-2 text-sm text-ink/55">{apiErrorMessage(bookingQuery.error)}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/find-booking">
            <Button>
              <Search className="h-4 w-4" /> Find my booking
            </Button>
          </Link>
          <Link href="/buses">
            <Button variant="outline">Book a trip</Button>
          </Link>
        </div>
      </div>
    );
  }

  const schedule = booking.schedule;
  const route = schedule?.route;
  const bus = schedule?.bus;
  const payment = booking.payment;
  const isGuest = !booking.userId;
  const contactChannel = booking.contactEmail || booking.contactPhone || 'your contact details';
  const isConfirmed = booking.status === 'CONFIRMED';
  const isPending = booking.status === 'PENDING';
  const isCancelled = booking.status === 'CANCELLED';
  const isExpired = booking.status === 'EXPIRED';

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
    <div className="bg-gradient-to-b from-royal-50/80 via-cream to-cream pb-16">
      <div className="container max-w-4xl pt-6 sm:pt-10">
        {/* status hero */}
        <div className="text-center print:hidden">
          {isConfirmed ? (
            <>
              <span className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-white shadow-[0_18px_40px_-14px_rgba(16,185,129,0.7)] sm:h-20 sm:w-20">
                <CheckCircle2 className="h-8 w-8 sm:h-10 sm:w-10" />
                <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/30" />
              </span>
              <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.24em] text-emerald-700">Booking confirmed</p>
              <h1 className="heading-page mt-2">You&apos;re all set for the road!</h1>
              <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-ink/60 sm:text-[15px]">
                Your seats are confirmed and your e-ticket is ready. A confirmation has been sent to{' '}
                <span className="font-semibold text-ink">{contactChannel}</span>.
              </p>
            </>
          ) : isPending ? (
            <>
              <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-amber-100 text-amber-700 sm:h-20 sm:w-20">
                <Clock className="h-8 w-8 animate-pulse sm:h-9 sm:w-9" />
              </span>
              <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.24em] text-amber-700">Awaiting payment</p>
              <h1 className="heading-page mt-2">Your seats are held!</h1>
              <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-ink/60 sm:text-[15px]">
                Complete payment before the hold expires to confirm your booking. This page updates automatically once payment is
                received.
              </p>
            </>
          ) : isCancelled ? (
            <>
              <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-rose-100 text-rose-600 sm:h-20 sm:w-20">
                <XCircle className="h-8 w-8 sm:h-9 sm:w-9" />
              </span>
              <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.24em] text-rose-600">Booking cancelled</p>
              <h1 className="heading-page mt-2">This trip has been cancelled</h1>
              <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-ink/60 sm:text-[15px]">
                {booking.cancellationReason ? `Reason: ${booking.cancellationReason}` : 'Your seats were released.'}
                {booking.refundAmount > 0 ? ` A refund of ${formatLKR(booking.refundAmount)} has been initiated.` : ''}
              </p>
            </>
          ) : isExpired ? (
            <>
              <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-espresso-100 text-espresso-600 sm:h-20 sm:w-20">
                <Clock className="h-8 w-8 sm:h-9 sm:w-9" />
              </span>
              <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.24em] text-espresso-600">Hold expired</p>
              <h1 className="heading-page mt-2">This hold has expired</h1>
              <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-ink/60 sm:text-[15px]">
                The payment window closed before this booking was paid, so the seats were released back to other travellers.
              </p>
            </>
          ) : null}

          <div className="mt-6 inline-flex max-w-full flex-wrap items-center justify-center gap-2 rounded-2xl border border-espresso-900/10 bg-white px-4 py-3 shadow-card sm:px-5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink/40">Booking reference</span>
            <span className="break-all font-mono text-base font-extrabold tracking-wider text-royal-900 sm:text-lg">{booking.reference}</span>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(booking.reference);
                toast.success('Reference copied');
              }}
              className="ml-1 inline-flex min-h-[36px] items-center rounded-lg bg-royal-50 px-3 py-1 text-[11px] font-bold text-royal-800 transition hover:bg-royal-100"
            >
              Copy
            </button>
          </div>
        </div>

        {isPending ? (
          <div className="mx-auto mt-7 max-w-lg rounded-2xl border border-espresso-900/10 bg-white p-4 text-center shadow-card sm:mt-8 sm:p-6">
            <Alert tone="warning" className="text-left">
              Your seats are held until <span className="font-bold">{formatTime(booking.expiresAt)}</span>. Pay now to confirm your ticket
              instantly.
            </Alert>
            <div className="mt-4 flex flex-col justify-center gap-2.5 xs:flex-row xs:flex-wrap xs:gap-3">
              <PayNowButton booking={booking} label="Complete payment" size="lg" />
              {!isGuest ? (
                <Link href={`/my-bookings/${booking.id}`} className="w-full xs:w-auto">
                  <Button variant="outline" size="lg" className="w-full">
                    Booking details
                  </Button>
                </Link>
              ) : (
                <Link href="/find-booking" className="w-full xs:w-auto">
                  <Button variant="outline" size="lg" className="w-full">
                    <Search className="h-4 w-4" /> Save &amp; find later
                  </Button>
                </Link>
              )}
            </div>
            {payment ? (
              <p className="mt-4 text-xs text-ink/45">
                Payment status: {payment.status.toLowerCase().replace('_', ' ')} · {payment.provider}
              </p>
            ) : null}
          </div>
        ) : null}

        {isConfirmed ? (
          <div className="mt-8 flex flex-col items-stretch justify-center gap-2.5 xs:flex-row xs:flex-wrap xs:items-center xs:gap-3 sm:mt-9 print:hidden">
            <Button variant="espresso" size="lg" className="w-full xs:w-auto" onClick={() => void download()} loading={downloading}>
              <Download className="h-4 w-4" /> Download PDF ticket
            </Button>
            {isGuest ? (
              <Link href="/find-booking" className="w-full xs:w-auto">
                <Button variant="outline" size="lg" className="w-full">
                  <Search className="h-4 w-4" /> Find my booking
                </Button>
              </Link>
            ) : (
              <Link href="/my-bookings" className="w-full xs:w-auto">
                <Button variant="outline" size="lg" className="w-full">
                  <Ticket className="h-4 w-4" /> My bookings
                </Button>
              </Link>
            )}
            <Link href="/buses" className="w-full xs:w-auto">
              <Button variant="ghost" size="lg" className="w-full">
                Book another trip <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        ) : null}

        {/* E-ticket */}
        {isConfirmed && (
          <div className="mt-7 animate-fade-up sm:mt-8">
            <TicketCard booking={booking} ticket={ticketQuery.data ?? booking.ticket ?? null} />
          </div>
        )}

        {/* journey + payment summary */}
        <div className="mt-7 grid gap-4 sm:mt-8 sm:gap-5 md:grid-cols-2 print:hidden">
          <div className="rounded-2xl border border-espresso-900/10 bg-white p-4 shadow-card sm:p-6">
            <p className="label-caps">Journey</p>
            {schedule && route ? (
              <>
                <h3 className="mt-2 break-words font-display text-xl font-semibold leading-tight text-ink sm:text-2xl">
                  {route.origin} <span className="text-royal-400">→</span> {route.destination}
                </h3>
                <div className="mt-4 space-y-2.5 text-[13px] text-ink/65 sm:text-sm">
                  <p className="flex items-start gap-2.5">
                    <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-royal-600" /> {formatDate(schedule.departAt, 'long')}
                  </p>
                  <p className="flex items-start gap-2.5">
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-royal-600" /> Departs {formatTime(schedule.departAt)} · Arrives {formatTime(schedule.arriveAt)} ({formatDuration(schedule.durationMinutes)})
                  </p>
                  <p className="flex items-start gap-2.5">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-royal-600" /> Boarding at {route.origin} · {route.name}
                  </p>
                  <p className="flex items-start gap-2.5">
                    <Users className="mt-0.5 h-4 w-4 shrink-0 text-royal-600" /> {bus?.name ?? 'Bustix coach'} · {bus?.registrationNumber ?? ''}
                  </p>
                </div>
              </>
            ) : (
              <p className="mt-2 text-sm text-ink/50">Journey details unavailable.</p>
            )}
          </div>

          <div className="rounded-2xl border border-espresso-900/10 bg-white p-4 shadow-card sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <p className="label-caps">Payment summary</p>
              {payment ? <Badge tone={paymentStatusTone(payment.status)}>{payment.status.replace('_', ' ')}</Badge> : null}
            </div>
            <div className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between text-ink/60">
                <span>Seats subtotal</span>
                <span className="font-semibold text-ink">{formatLKR(booking.subtotal, { decimals: true })}</span>
              </div>
              {booking.discountAmount > 0 ? (
                <div className="flex justify-between text-emerald-700">
                  <span>Route discount</span>
                  <span className="font-semibold">− {formatLKR(booking.discountAmount, { decimals: true })}</span>
                </div>
              ) : null}
              {booking.surchargeAmount > 0 ? (
                <div className="flex justify-between text-espresso-700">
                  <span>Seasonal surcharge</span>
                  <span className="font-semibold">+ {formatLKR(booking.surchargeAmount, { decimals: true })}</span>
                </div>
              ) : null}
              {booking.promoDiscount > 0 ? (
                <div className="flex justify-between text-emerald-700">
                  <span>Promo {booking.promoCode}</span>
                  <span className="font-semibold">− {formatLKR(booking.promoDiscount, { decimals: true })}</span>
                </div>
              ) : null}
              <div className="flex justify-between text-ink/60">
                <span>Booking fee</span>
                <span className="font-semibold text-ink">{formatLKR(booking.bookingFee, { decimals: true })}</span>
              </div>
              <div className="flex items-center justify-between border-t border-espresso-900/10 pt-3">
                <span className="font-bold text-ink">Total</span>
                <span className="font-display text-2xl font-semibold text-royal-900">{formatLKR(booking.totalAmount, { decimals: true })}</span>
              </div>
            </div>
            <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-espresso-50/70 px-3.5 py-2.5 text-xs text-ink/60">
              <Landmark className="mt-0.5 h-4 w-4 shrink-0 text-royal-600" />
              {payment ? (
                <span>
                  {payment.provider} · {payment.status === 'SUCCESS' && payment.paidAt ? `Paid ${formatDate(payment.paidAt)} at ${formatTime(payment.paidAt)}` : payment.status.toLowerCase().replace('_', ' ')}
                </span>
              ) : (
                <span>No payment recorded yet</span>
              )}
            </div>
            {booking.refundAmount > 0 ? (
              <p className="mt-3 text-xs font-semibold text-emerald-700">Refund initiated: {formatLKR(booking.refundAmount)}</p>
            ) : null}
          </div>
        </div>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 rounded-2xl border border-espresso-900/10 bg-white/70 px-4 py-4 text-center text-xs font-semibold text-ink/55 sm:mt-8 sm:px-5">
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-royal-600" /> Secure booking protected by Bustix
          </span>
          <span className="inline-flex items-center gap-2">
            <Ticket className="h-4 w-4 text-royal-600" />
            {isGuest ? 'Guest booking — keep your reference and contact details to manage it' : 'Manage or cancel from My Bookings'}
          </span>
          <button type="button" onClick={() => router.push('/contact')} className="inline-flex min-h-[36px] items-center font-bold text-royal-700 hover:underline">
            Need help? Contact support
          </button>
        </div>
      </div>
    </div>
  );
}
