'use client';

import type { PaymentDto } from '@bustix/shared-types';
import { api, refreshClientSession } from '@/lib/api';
import { bookingAccessHeaders, getGuestBookingToken, setGuestPaymentToken } from '@/lib/guest';
import { downloadBlob } from '@/lib/utils';

export interface InitiatePaymentResult {
  payment: PaymentDto;
  provider: 'PAYHERE' | 'SANDBOX';
  mode: 'live' | 'sandbox';
  checkoutUrl: string;
  fields?: Record<string, string>;
}

export type StartPaymentOutcome =
  | { kind: 'sandbox'; paymentId: string; payment: PaymentDto }
  | { kind: 'payhere'; url: string; fields: Record<string, string>; payment: PaymentDto };

/** Initialise a payment for a pending booking and describe how the browser should continue. */
export async function startPayment(bookingId: string): Promise<StartPaymentOutcome> {
  const token = getGuestBookingToken(bookingId);
  const res = await api<InitiatePaymentResult>('/payments/initiate', {
    method: 'POST',
    headers: token ? { 'x-booking-token': token } : undefined,
    body: { bookingId },
  });
  if (token) setGuestPaymentToken(res.payment.id, token);
  if (res.provider === 'SANDBOX' || res.mode === 'sandbox') {
    return { kind: 'sandbox', paymentId: res.payment.id, payment: res.payment };
  }
  return { kind: 'payhere', url: res.checkoutUrl, fields: res.fields ?? {}, payment: res.payment };
}

/** Builds and submits a hidden auto-posting form (required by PayHere's hosted checkout). */
export function submitPayHereForm(url: string, fields: Record<string, string>) {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = url;
  form.style.display = 'none';
  for (const [key, value] of Object.entries(fields)) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = key;
    input.value = value;
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
}

export async function downloadTicketPdf(bookingId: string, fallbackName = 'bustix-ticket.pdf') {
  const url = `/api/tickets/booking/${bookingId}/pdf`;
  const headers = bookingAccessHeaders(bookingId);
  let res = await fetch(url, { credentials: 'include', headers });
  if (res.status === 401) {
    const refreshed = await refreshClientSession();
    if (refreshed) res = await fetch(url, { credentials: 'include', headers });
  }
  if (!res.ok) {
    let message = 'Unable to download the ticket PDF';
    try {
      const body = await res.json();
      if (body?.error?.message) message = body.error.message;
    } catch {
      // keep default message
    }
    throw new Error(message);
  }
  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') ?? '';
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  downloadBlob(blob, match?.[1] ?? fallbackName);
}
