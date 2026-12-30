import type { Request } from 'express';
import type { Prisma } from '@prisma/client';
import type { AuthUser } from './auth.decorators';
import { AppError } from './http';
import { randomToken, safeEqual, sha256Hex } from './crypto.util';

export const GUEST_SESSION_HEADER = 'x-guest-session';
export const GUEST_BOOKING_TOKEN_HEADER = 'x-booking-token';
const SESSION_RE = /^[A-Za-z0-9_-]{24,128}$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{24,200}$/;

export interface SeatHolder {
  userId: string | null;
  guestSessionId: string | null;
}

export interface BookingAccessActor {
  id?: string;
  role?: string;
  guestToken?: string;
}

export function isStaffActor(actor?: BookingAccessActor | null): boolean {
  return Boolean(actor?.role && actor.role !== 'CUSTOMER');
}

function singleHeader(req: Request | undefined, name: string): string | null {
  const value = req?.headers?.[name];
  if (Array.isArray(value)) return value[0] ?? null;
  return typeof value === 'string' ? value : null;
}

export function guestSessionFromRequest(req?: Request): string | null {
  const raw = singleHeader(req, GUEST_SESSION_HEADER)?.trim();
  return raw && SESSION_RE.test(raw) ? raw : null;
}

export function guestTokenFromRequest(req?: Request): string | undefined {
  const header = singleHeader(req, GUEST_BOOKING_TOKEN_HEADER)?.trim();
  const query = req?.query as Record<string, unknown> | undefined;
  const fromQuery = typeof query?.token === 'string' ? query.token : typeof query?.guestToken === 'string' ? query.guestToken : undefined;
  const raw = header || fromQuery?.trim();
  return raw && TOKEN_RE.test(raw) ? raw : undefined;
}

export function requireSeatHolder(user: AuthUser | undefined, req?: Request): SeatHolder {
  const guestSessionId = guestSessionFromRequest(req);
  if (user) return { userId: user.id, guestSessionId };
  if (!guestSessionId) {
    throw new AppError('GUEST_SESSION_REQUIRED', 'Your session could not be identified. Please refresh and try again.', 400);
  }
  return { userId: null, guestSessionId };
}

export function holderWhere(holder: SeatHolder): Prisma.SeatHoldWhereInput {
  const parts: Prisma.SeatHoldWhereInput[] = [];
  if (holder.userId) parts.push({ userId: holder.userId });
  if (holder.guestSessionId) parts.push({ guestSessionId: holder.guestSessionId, userId: null });
  if (parts.length === 1) return parts[0];
  return { OR: parts };
}

export function holdBelongsToHolder(
  hold: { userId?: string | null; guestSessionId?: string | null },
  holder: SeatHolder,
): boolean {
  if (holder.userId && hold.userId === holder.userId) return true;
  return Boolean(holder.guestSessionId) && hold.guestSessionId === holder.guestSessionId;
}

export function newGuestBookingToken(): string {
  return randomToken(32);
}

export function hashGuestBookingToken(token: string): string {
  return sha256Hex(token);
}

export function canAccessBooking(
  booking: { userId: string | null; guestTokenHash: string | null },
  actor?: BookingAccessActor | null,
): boolean {
  if (!actor) return false;
  if (isStaffActor(actor)) return true;
  if (actor.id && booking.userId === actor.id) return true;
  if (!booking.userId && booking.guestTokenHash && actor.guestToken) {
    return safeEqual(sha256Hex(actor.guestToken), booking.guestTokenHash);
  }
  return false;
}

export function guestContactEmail(booking: {
  contactEmail?: string | null;
  passengers?: { email?: string | null }[];
}): string | null {
  const candidates = [booking.contactEmail, ...(booking.passengers ?? []).map((p) => p.email)];
  for (const c of candidates) {
    const value = c?.trim();
    if (value && value.includes('@') && !value.endsWith('@bustix.local')) return value;
  }
  return null;
}

export function guestContactPhone(booking: {
  contactPhone?: string | null;
  passengers?: { phone?: string | null }[];
}): string | null {
  const candidates = [booking.contactPhone, ...(booking.passengers ?? []).map((p) => p.phone)];
  for (const c of candidates) {
    const value = c?.trim();
    if (value) return value;
  }
  return null;
}
