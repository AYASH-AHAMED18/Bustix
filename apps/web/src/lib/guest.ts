'use client';

const GUEST_SESSION_KEY = 'bustix-guest-session';
const BOOKING_TOKEN_PREFIX = 'bustix-guest-booking:';
const PAYMENT_TOKEN_PREFIX = 'bustix-guest-payment:';
const TOKEN_RE = /^[A-Za-z0-9_-]{24,200}$/;

export function getGuestSessionId(): string {
  if (typeof window === 'undefined') return '';
  try {
    const existing = window.sessionStorage.getItem(GUEST_SESSION_KEY);
    if (existing && /^[A-Za-z0-9_-]{24,128}$/.test(existing)) return existing;
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    const created = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    window.sessionStorage.setItem(GUEST_SESSION_KEY, created);
    return created;
  } catch {
    return '';
  }
}

/** Sent on every seat/booking request so guests (and guests who sign in mid-flow) keep ownership. */
export function guestSessionHeaders(): Record<string, string> {
  const id = getGuestSessionId();
  return id ? { 'x-guest-session': id } : {};
}

export function isSyntheticEmail(email: string | null | undefined): boolean {
  return !email || email.endsWith('@bustix.local');
}

export function setGuestBookingToken(bookingId: string, token: string): void {
  if (typeof window === 'undefined' || !bookingId || !TOKEN_RE.test(token)) return;
  try {
    window.localStorage.setItem(`${BOOKING_TOKEN_PREFIX}${bookingId}`, token);
  } catch {
    // storage may be unavailable in private mode
  }
}

export function getGuestBookingToken(bookingId: string | null | undefined): string | null {
  if (typeof window === 'undefined' || !bookingId) return null;
  try {
    const token = window.localStorage.getItem(`${BOOKING_TOKEN_PREFIX}${bookingId}`);
    return token && TOKEN_RE.test(token) ? token : null;
  } catch {
    return null;
  }
}

/** Supports shared confirmation links of the form `/booking-confirmation/:id?token=...`. */
export function resolveGuestBookingToken(bookingId: string | null | undefined): string | null {
  const stored = getGuestBookingToken(bookingId);
  if (stored) return stored;
  if (typeof window === 'undefined' || !bookingId) return null;
  const fromUrl = new URLSearchParams(window.location.search).get('token');
  if (fromUrl && TOKEN_RE.test(fromUrl)) {
    setGuestBookingToken(bookingId, fromUrl);
    return fromUrl;
  }
  return null;
}

export function bookingAccessHeaders(bookingId: string | null | undefined): Record<string, string> {
  const token = resolveGuestBookingToken(bookingId);
  return token ? { 'x-booking-token': token } : {};
}

export function setGuestPaymentToken(paymentId: string, token: string): void {
  if (typeof window === 'undefined' || !paymentId || !TOKEN_RE.test(token)) return;
  try {
    window.localStorage.setItem(`${PAYMENT_TOKEN_PREFIX}${paymentId}`, token);
  } catch {
    // ignore
  }
}

export function getGuestPaymentToken(paymentId: string | null | undefined): string | null {
  if (typeof window === 'undefined' || !paymentId) return null;
  try {
    const token = window.localStorage.getItem(`${PAYMENT_TOKEN_PREFIX}${paymentId}`);
    return token && TOKEN_RE.test(token) ? token : null;
  } catch {
    return null;
  }
}

export function paymentAccessHeaders(paymentId: string | null | undefined): Record<string, string> {
  const token = getGuestPaymentToken(paymentId);
  return token ? { 'x-booking-token': token } : {};
}
