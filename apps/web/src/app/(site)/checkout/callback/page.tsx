'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Clock, Loader2, XCircle } from 'lucide-react';
import type { PaymentDto } from '@bustix/shared-types';
import { api } from '@/lib/api';
import { getGuestPaymentToken, paymentAccessHeaders, setGuestBookingToken } from '@/lib/guest';
import { useSeatSelection } from '@/stores/seat-selection-store';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/feedback';

interface PaymentStatusResult {
  payment: PaymentDto | null;
  bookingId: string;
  bookingReference: string;
  bookingStatus: string;
  expiresAt: string | null;
  isGuest?: boolean;
}

function CallbackInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const resetSelection = useSeatSelection((s) => s.reset);
  const paymentId = searchParams.get('paymentId') ?? searchParams.get('payment_id') ?? searchParams.get('order_id') ?? '';
  const fallbackBookingId = searchParams.get('bookingId') ?? '';
  const [timedOut, setTimedOut] = useState(false);
  const redirected = useRef(false);

  useEffect(() => {
    const t = setTimeout(() => setTimedOut(true), 45_000);
    return () => clearTimeout(t);
  }, []);

  const { data, error } = useQuery({
    queryKey: ['payment-status', paymentId],
    enabled: !!paymentId,
    queryFn: () =>
      api<PaymentStatusResult>(`/payments/${paymentId}/status`, {
        headers: paymentAccessHeaders(paymentId),
      }),
    refetchInterval: (q) => {
      const status = q.state.data?.payment?.status;
      if (timedOut) return false;
      return status === 'PENDING' || !status ? 1800 : false;
    },
  });

  useEffect(() => {
    if (!data?.bookingId) return;
    const token = getGuestPaymentToken(paymentId);
    if (token) setGuestBookingToken(data.bookingId, token);
  }, [data?.bookingId, paymentId]);

  useEffect(() => {
    if (!data || redirected.current) return;
    const status = data.payment?.status;
    if (status === 'SUCCESS' || data.bookingStatus === 'CONFIRMED') {
      redirected.current = true;
      const token = getGuestPaymentToken(paymentId);
      if (token) setGuestBookingToken(data.bookingId, token);
      resetSelection();
      router.replace(`/booking-confirmation/${data.bookingId}`);
    }
  }, [data, paymentId, router, resetSelection]);

  const bookingId = data?.bookingId ?? fallbackBookingId;
  const bookingHref = bookingId
    ? data?.isGuest
      ? `/booking-confirmation/${bookingId}`
      : `/my-bookings/${bookingId}`
    : '';
  const listHref = data?.isGuest ? '/find-booking' : '/my-bookings';
  const listLabel = data?.isGuest ? 'Find my booking' : 'My bookings';
  const status = data?.payment?.status;
  const failed = status === 'FAILED' || status === 'CANCELLED';
  const settled = status === 'SUCCESS' || data?.bookingStatus === 'CONFIRMED';
  const pending = !failed && !settled && !timedOut;

  return (
    <div className="container flex min-h-[70vh] max-w-xl flex-col items-center justify-center py-14 text-center">
      {settled ? (
        <>
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-8 w-8" />
          </span>
          <h1 className="heading-page mt-5">Payment confirmed!</h1>
          <p className="mt-2 text-sm text-ink/55">Taking you to your ticket…</p>
          <Link href={bookingHref || listHref} className="mt-6">
            <Button>View booking</Button>
          </Link>
        </>
      ) : failed ? (
        <>
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-rose-50 text-rose-600">
            <XCircle className="h-8 w-8" />
          </span>
          <h1 className="heading-page mt-5">Payment was not completed</h1>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-ink/55">
            {data?.payment?.failureReason || 'Your bank or the payment gateway declined this transaction. Your seats stay held until the timer runs out.'}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {bookingHref ? (
              <Link href={bookingHref}>
                <Button>Retry payment</Button>
              </Link>
            ) : null}
            <Link href={listHref}>
              <Button variant="outline">{listLabel}</Button>
            </Link>
          </div>
        </>
      ) : timedOut || error || !paymentId ? (
        <>
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-50 text-amber-600">
            <Clock className="h-8 w-8" />
          </span>
          <h1 className="heading-page mt-5">Still verifying your payment</h1>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-ink/55">
            We haven&apos;t received final confirmation yet. If you completed payment, your ticket will appear as soon as the
            gateway notifies us. You can also retrieve it with Find my booking using your reference and contact details.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {bookingHref ? (
              <Link href={bookingHref}>
                <Button>Check booking status</Button>
              </Link>
            ) : null}
            <Link href="/find-booking">
              <Button variant="outline">Find my booking</Button>
            </Link>
            {!data?.isGuest ? (
              <Link href="/my-bookings">
                <Button variant="outline">My bookings</Button>
              </Link>
            ) : null}
          </div>
        </>
      ) : (
        <>
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-royal-50 text-royal-700">
            <Loader2 className="h-8 w-8 animate-spin" />
          </span>
          <h1 className="heading-page mt-5">Confirming your payment…</h1>
          <p className="mt-2 text-sm text-ink/55">Please keep this window open while we verify the transaction with the gateway.</p>
          {data?.payment?.status === 'PENDING' ? (
            <div className="mt-6 w-full max-w-sm">
              <Alert tone="info">Waiting for the payment provider to send its confirmation…</Alert>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

export default function CheckoutCallbackPage() {
  return (
    <Suspense fallback={<div className="flex min-h-[60vh] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-royal-600" /></div>}>
      <CallbackInner />
    </Suspense>
  );
}
