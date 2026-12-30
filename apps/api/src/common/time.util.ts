import { TIMEZONE_OFFSET_MINUTES } from '@bustix/shared-config';

const OFFSET_MS = TIMEZONE_OFFSET_MINUTES * 60_000;

function pad(n: number, len = 2): string {
  return String(n).padStart(len, '0');
}

/** Converts an Asia/Colombo local date + time (no DST) into a UTC Date. */
export function colomboToUtc(date: string, time: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hh, mm, 0, 0) - OFFSET_MS);
}

/** Returns the Asia/Colombo calendar date (YYYY-MM-DD) for an instant. */
export function toColomboDate(date: Date): string {
  const shifted = new Date(date.getTime() + OFFSET_MS);
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

/** Returns the Asia/Colombo wall-clock time (HH:mm). */
export function toColomboTime(date: Date): string {
  const shifted = new Date(date.getTime() + OFFSET_MS);
  return `${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`;
}

export function toColomboDateTime(date: Date): string {
  return `${toColomboDate(date)} ${toColomboTime(date)}`;
}

export function colomboDateTimeToUtc(date: string, time: string): Date {
  return colomboToUtc(date, time);
}

/** UTC range [start, end) covering a full Asia/Colombo calendar day. */
export function colomboDayRange(date: string): { start: Date; end: Date } {
  const start = colomboToUtc(date, '00:00');
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

export function todayColombo(): string {
  return toColomboDate(new Date());
}

export function addDaysToDateString(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function diffMinutes(start: Date, end: Date): number {
  return Math.round((end.getTime() - start.getTime()) / 60_000);
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

export function formatColombo(date: Date, opts: Intl.DateTimeFormatOptions = {}): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    ...opts,
  }).format(date);
}

export function formatColomboDateTime(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h <= 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function startOfColomboDay(date: Date): Date {
  const d = toColomboDate(date);
  return colomboToUtc(d, '00:00');
}

export function parseDateOnly(date: string): Date {
  return colomboToUtc(date, '00:00');
}

export function toIso(value: Date | string | null | undefined): string {
  if (!value) return '';
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
