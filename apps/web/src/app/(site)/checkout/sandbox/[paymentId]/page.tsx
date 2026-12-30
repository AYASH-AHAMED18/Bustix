'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Landmark,
  Loader2,
  Lock,
  ShieldCheck,
  Smartphone,
  Timer,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import type { PaymentDto } from '@bustix/shared-types';
import { api, apiErrorMessage } from '@/lib/api';
import { getGuestPaymentToken, paymentAccessHeaders, setGuestBookingToken } from '@/lib/guest';
import { useSeatSelection } from '@/stores/seat-selection-store';
import { useCountdown } from '@/lib/socket';
import { cn, formatDate, formatLKR, formatTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Alert, EmptyState } from '@/components/ui/feedback';
import { Skeleton } from '@/components/ui/skeleton';

interface PaymentStatusResult {
  payment: PaymentDto | null;
  bookingId: string;
  bookingReference: string;
  bookingStatus: string;
  expiresAt: string | null;
  isGuest?: boolean;
  bookingSummary?: {
    reference: string;
    origin: string;
    destination: string;
    busName: string;
    departAt: string;
    seatNumbers: string[];
    passengerNames: string[];
    contactEmail: string;
    contactPhone: string;
    totalAmount: number;
    currency: string;
  };
}

const METHODS = [
  { id: 'card', label: 'Card', icon: CreditCard, hint: 'Visa, Mastercard, AMEX' },
  { id: 'bank', label: 'Online Banking', icon: Landmark, hint: 'Direct debit' },
  { id: 'wallet', label: 'eWallet', icon: Smartphone, hint: 'eZ Cash, mCash' },
];

export default function SandboxPaymentPage({ params }: { params: { paymentId: string } }) {
  const router = useRouter();
  const resetSelection = useSeatSelection((s) => s.reset);
  const [method, setMethod] = useState('card');
  const [processing, setProcessing] = useState<'success' | 'failure' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const statusQuery = useQuery({
    queryKey: ['payment-status', params.paymentId],
    queryFn: () =>
      api<PaymentStatusResult>(`/payments/${params.paymentId}/status`, {
        headers: paymentAccessHeaders(params.paymentId),
      }),
    refetchInterval: (q) => {
      const st = q.state.data?.payment?.status;
      return st === 'PENDING' ? 5000 : false;
    },
  });

  const data = statusQuery.data;
  const countdown = useCountdown(data?.payment?.status === 'PENDING' ? data.expiresAt : null);

  useEffect(() => {
    if (data?.payment?.status === 'SUCCESS' && data.bookingStatus === 'CONFIRMED') {
      const token = getGuestPaymentToken(params.paymentId);
      if (token) setGuestBookingToken(data.bookingId, token);
      const timer = setTimeout(() => router.replace(`/booking-confirmation/${data.bookingId}`), 1200);
      return () => clearTimeout(timer);
    }
  }, [data, params.paymentId, router]);

  const complete = async (outcome: 'success' | 'failure') => {
    if (!data?.payment) return;
    setProcessing(outcome);
    setError(null);
    try {
      const res = await api<PaymentStatusResult>(`/payments/${params.paymentId}/sandbox-complete`, {
        method: 'POST',
        headers: paymentAccessHeaders(params.paymentId),
        body: { outcome },
      });
      if (outcome === 'success') {
        const token = getGuestPaymentToken(params.paymentId);
        if (token) setGuestBookingToken(res.bookingId, token);
        toast.success('Payment successful');
        resetSelection();
        router.replace(`/booking-confirmation/${res.bookingId}`);
      } else {
        setProcessing(null);
        toast.error('Payment declined by sandbox gateway');
        void statusQuery.refetch();
      }
    } catch (e) {
      setError(apiErrorMessage(e));
      setProcessing(null);
      void statusQuery.refetch();
    }
  };

  if (statusQuery.isLoading) {
    return (
      <div className="container max-w-5xl py-10">
        <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
          <Skeleton className="h-[460px] rounded-3xl" />
          <Skeleton className="h-[360px] rounded-3xl" />
        </div>
      </div>
    );
  }

  if (statusQuery.isError || !data || !data.payment) {
    return (
      <div className="container py-16">
        <EmptyState
          icon={<XCircle />}
          title="Payment not found"
          description={apiErrorMessage(statusQuery.error) || 'This payment session is unavailable or has expired.'}
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <Link href="/find-booking">
                <Button>Find my booking</Button>
              </Link>
              <Link href="/">
                <Button variant="outline">Home</Button>
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  const payment = data.payment;
  const bookingHref = data.isGuest ? `/booking-confirmation/${data.bookingId}` : `/my-bookings/${data.bookingId}`;
  const listHref = data.isGuest ? '/find-booking' : '/my-bookings';
  const paid = payment.status === 'SUCCESS' || data.bookingStatus === 'CONFIRMED';
  const failed = payment.status === 'FAILED' || payment.status === 'CANCELLED';
  const expired = payment.status === 'PENDING' && countdown.expired;
  const active = payment.status === 'PENDING' && !expired;

  return (
    <div className="relative min-h-[calc(100vh-72px)] overflow-hidden bg-royal-950 py-10 text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(800px_420px_at_80%_0%,rgba(132,78,185,0.5),transparent_60%),radial-gradient(600px_340px_at_5%_100%,rgba(217,164,65,0.2),transparent_60%)]" />
      <div className="container relative max-w-5xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link href={bookingHref} className="inline-flex items-center gap-1.5 text-sm font-semibold text-white/60 transition hover:text-white">
            <ArrowLeft className="h-4 w-4" /> Back to booking
          </Link>
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-gold-300">
            <ShieldCheck className="h-3.5 w-3.5" /> Sandbox Payment Gateway
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
          {/* gateway card */}
          <div className="rounded-[28px] border border-white/10 bg-white/[0.06] p-6 backdrop-blur-xl sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/45">Amount payable</p>
                <p className="mt-2 font-display text-5xl font-semibold leading-none text-gold-300">
                  {formatLKR(payment.amount, { decimals: true })}
                </p>
                <p className="mt-2 text-xs font-semibold text-white/50">
                  Booking {data.bookingReference} · {payment.currency}
                </p>
              </div>
              <div className="hidden h-14 w-14 items-center justify-center rounded-2xl bg-white/10 text-gold-300 sm:flex">
                <Lock className="h-6 w-6" />
              </div>
            </div>

            {paid ? (
              <div className="mt-8 rounded-2xl border border-emerald-300/30 bg-emerald-400/10 p-6 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-300" />
                <p className="mt-3 text-lg font-extrabold">Payment captured</p>
                <p className="mt-1 text-sm text-white/60">Redirecting you to your confirmed booking…</p>
              </div>
            ) : failed ? (
              <div className="mt-8 space-y-4">
                <Alert tone="danger" title="Payment was not completed" className="border-rose-300/30 bg-rose-500/10 text-rose-100">
                  {payment.failureReason || 'The sandbox gateway declined this transaction. Your seats are released once the hold expires.'}
                </Alert>
                <div className="flex flex-wrap gap-3">
                  <Link href={bookingHref}>
                    <Button variant="gold">Return to booking</Button>
                  </Link>
                  <Link href={listHref}>
                    <Button variant="outline" className="border-white/20 bg-white/5 text-white hover:bg-white/10 hover:text-white">
                      {data.isGuest ? 'Find my booking' : 'All bookings'}
                    </Button>
                  </Link>
                </div>
              </div>
            ) : expired ? (
              <div className="mt-8 space-y-4">
                <Alert tone="warning" title="Payment session expired" className="border-amber-300/30 bg-amber-400/10 text-amber-100">
                  The seat hold timed out before payment was completed. You can start a new payment from your booking if seats are still available.
                </Alert>
                <Link href={bookingHref}>
                  <Button variant="gold">View booking</Button>
                </Link>
              </div>
            ) : (
              <>
                {error ? <Alert tone="danger" className="mt-6 border-rose-300/30 bg-rose-500/10 text-rose-100">{error}</Alert> : null}
                <div className="mt-8">
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/45">Choose payment method</p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    {METHODS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setMethod(m.id)}
                        className={cn(
                          'rounded-2xl border p-4 text-left transition',
                          method === m.id
                            ? 'border-gold-300 bg-gold-400/15 text-white'
                            : 'border-white/10 bg-white/[0.04] text-white/65 hover:border-white/25 hover:bg-white/[0.08]',
                        )}
                      >
                        <m.icon className={cn('h-5 w-5', method === m.id ? 'text-gold-300' : 'text-white/50')} />
                        <p className="mt-3 text-sm font-bold">{m.label}</p>
                        <p className="mt-0.5 text-[11px] text-white/45">{m.hint}</p>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.04] p-5">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/45">Sandbox card details</p>
                    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white/50">Test mode</span>
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_100px_80px]">
                    <div className="rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-3">
                      <p className="text-[9px] font-bold uppercase tracking-wider text-white/35">Card number</p>
                      <p className="mt-0.5 font-mono text-sm tracking-wider text-white/85">4242 4242 4242 4242</p>
                    </div>
                    <div className="rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-3">
                      <p className="text-[9px] font-bold uppercase tracking-wider text-white/35">Expiry</p>
                      <p className="mt-0.5 font-mono text-sm text-white/85">12 / 30</p>
                    </div>
                    <div className="rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-3">
                      <p className="text-[9px] font-bold uppercase tracking-wider text-white/35">CVC</p>
                      <p className="mt-0.5 font-mono text-sm text-white/85">•••</p>
                    </div>
                  </div>
                  <p className="mt-3 text-[11px] leading-relaxed text-white/40">
                    This is a simulated gateway for local development. No real card is charged — choose the outcome below to test the
                    full payment lifecycle.
                  </p>
                </div>

                <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                  <Button variant="gold" size="lg" className="flex-1" onClick={() => void complete('success')} loading={processing === 'success'} disabled={!!processing}>
                    {processing === 'success' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
                    Pay {formatLKR(payment.amount)}
                  </Button>
                  <Button
                    variant="outline"
                    size="lg"
                    className="border-white/20 bg-white/5 text-white hover:border-rose-300/50 hover:bg-rose-500/10 hover:text-rose-100"
                    onClick={() => void complete('failure')}
                    loading={processing === 'failure'}
                    disabled={!!processing}
                  >
                    Simulate decline
                  </Button>
                </div>
                <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-[11px] text-white/40">
                  <Lock className="h-3 w-3" /> Simulated 256-bit encrypted checkout · no real funds move
                </p>
              </>
            )}
          </div>

          {/* order summary */}
          <aside className="space-y-4">
            <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-6 backdrop-blur">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/45">Order summary</p>
              <div className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between text-white/60">
                  <span>Booking reference</span>
                  <span className="font-mono font-bold text-white">{data.bookingReference}</span>
                </div>
                <div className="flex justify-between text-white/60">
                  <span>Provider</span>
                  <span className="font-semibold text-white">{payment.provider}</span>
                </div>
                <div className="flex justify-between text-white/60">
                  <span>Status</span>
                  <span className={cn('font-bold', paid ? 'text-emerald-300' : failed || expired ? 'text-rose-300' : 'text-gold-300')}>
                    {paid ? 'Paid' : failed ? payment.status : expired ? 'Expired' : 'Awaiting payment'}
                  </span>
                </div>
                <div className="flex justify-between border-t border-white/10 pt-3 text-white/60">
                  <span>Total</span>
                  <span className="font-display text-2xl font-semibold text-gold-300">{formatLKR(payment.amount, { decimals: true })}</span>
                </div>
              </div>
              {data.bookingSummary ? (
                <div className="mt-4 space-y-1.5 border-t border-white/10 pt-4 text-xs text-white/55">
                  <p className="text-sm font-bold text-white/85">
                    {data.bookingSummary.origin} → {data.bookingSummary.destination}
                  </p>
                  <p>
                    {data.bookingSummary.busName} · {formatDate(data.bookingSummary.departAt, 'weekday')} at{' '}
                    {formatTime(data.bookingSummary.departAt)}
                  </p>
                  <p>Seats {data.bookingSummary.seatNumbers.join(', ')}</p>
                  <p className="truncate">Passengers: {data.bookingSummary.passengerNames.join(', ')}</p>
                  {(data.bookingSummary.contactEmail || data.bookingSummary.contactPhone) ? (
                    <p className="truncate">
                      Contact: {[data.bookingSummary.contactEmail, data.bookingSummary.contactPhone].filter(Boolean).join(' · ')}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {active ? (
                <div className="mt-5 flex items-center justify-between rounded-xl border border-white/10 bg-royal-950/40 px-3.5 py-2.5 text-xs font-bold">
                  <span className="inline-flex items-center gap-1.5 text-white/65">
                    <Timer className="h-4 w-4 text-gold-300" /> Seats held for
                  </span>
                  <span className="font-mono text-sm text-gold-300">{countdown.label}</span>
                </div>
              ) : null}
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-xs leading-relaxed text-white/45">
              <p className="font-bold text-white/65">What happens after payment?</p>
              <p className="mt-1.5">
                Your seats are instantly confirmed and a digital ticket with QR code is issued. You can download the PDF ticket right
                away from the confirmation page.
              </p>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
