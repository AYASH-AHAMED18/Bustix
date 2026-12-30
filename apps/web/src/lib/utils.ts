import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { BookingStatus, BusType, PaymentStatus, SeatCategory } from '@bustix/shared-types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const lkrFormatter = new Intl.NumberFormat('en-LK', {
  style: 'currency',
  currency: 'LKR',
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

const lkrDecimalFormatter = new Intl.NumberFormat('en-LK', {
  style: 'currency',
  currency: 'LKR',
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});

export function formatLKR(amount: number, opts?: { decimals?: boolean }) {
  const value = Number.isFinite(amount) ? amount : 0;
  if (opts?.decimals) return lkrDecimalFormatter.format(value);
  return lkrFormatter.format(Math.round(value));
}

export function formatNumber(n: number) {
  return new Intl.NumberFormat('en-LK').format(n ?? 0);
}

export function formatDate(value: string | Date | null | undefined, style: 'short' | 'long' | 'weekday' = 'short') {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';
  const timeZone = 'Asia/Colombo';
  if (style === 'long') {
    return new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
  }
  if (style === 'weekday') {
    return new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short', day: 'numeric', month: 'short' }).format(d);
  }
  return new Intl.DateTimeFormat('en-GB', { timeZone, day: '2-digit', month: 'short', year: 'numeric' }).format(d);
}

export function formatTime(value: string | Date | null | undefined) {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', hour: '2-digit', minute: '2-digit', hour12: true }).format(d);
}

export function formatDateTime(value: string | Date | null | undefined) {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';
  return `${formatDate(d)} · ${formatTime(d)}`;
}

export function colomboDateString(date: Date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(date);
}

export function colomboTimeString(value: string | Date | null | undefined) {
  if (!value) return '';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
}

export function addDaysToDateString(dateStr: string, days: number) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function formatDuration(minutes: number | null | undefined) {
  if (!minutes || minutes <= 0) return '—';
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function relativeTime(value: string | Date) {
  const d = typeof value === 'string' ? new Date(value) : value;
  const diff = Date.now() - d.getTime();
  const abs = Math.abs(diff);
  const min = Math.round(abs / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ${diff >= 0 ? 'ago' : 'from now'}`;
  const hrs = Math.round(min / 60);
  if (hrs < 24) return `${hrs}h ${diff >= 0 ? 'ago' : 'from now'}`;
  const days = Math.round(hrs / 24);
  if (days < 7) return `${days}d ${diff >= 0 ? 'ago' : 'from now'}`;
  return formatDate(d);
}

export const BUS_TYPE_LABELS: Record<BusType, string> = {
  NORMAL: 'Normal',
  SEMI_LUXURY: 'Semi Luxury',
  LUXURY: 'Luxury',
  AC_SEMI_LUXURY: 'AC Semi Luxury',
  AC_LUXURY: 'AC Luxury',
};

export const BUS_TYPE_ORDER: BusType[] = ['NORMAL', 'SEMI_LUXURY', 'LUXURY', 'AC_SEMI_LUXURY', 'AC_LUXURY'];

export const SEAT_CATEGORY_LABELS: Record<SeatCategory, string> = {
  STANDARD: 'Standard',
  PREMIUM: 'Premium',
};

export function bookingStatusTone(status: BookingStatus): 'success' | 'warning' | 'danger' | 'neutral' | 'info' {
  switch (status) {
    case 'CONFIRMED':
      return 'success';
    case 'PENDING':
      return 'warning';
    case 'CANCELLED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function paymentStatusTone(status: PaymentStatus): 'success' | 'warning' | 'danger' | 'neutral' | 'info' {
  switch (status) {
    case 'SUCCESS':
      return 'success';
    case 'PENDING':
      return 'warning';
    case 'FAILED':
    case 'CANCELLED':
      return 'danger';
    case 'REFUNDED':
      return 'info';
    case 'REFUND_PENDING':
      return 'warning';
    default:
      return 'neutral';
  }
}

export function statusLabel(status: string) {
  return status
    .toLowerCase()
    .split('_')
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(' ');
}

export function initials(name: string | null | undefined) {
  if (!name) return 'BX';
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export function truncate(str: string, n: number) {
  return str.length > n ? `${str.slice(0, n - 1)}…` : str;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function getCsvFromError(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong';
}

export function maskEmail(email: string) {
  const [user, domain] = email.split('@');
  if (!domain || !user) return email;
  return `${user.slice(0, 2)}***@${domain}`;
}

export function seatNumberSort(a: string, b: string) {
  const na = parseInt(a.replace(/\D/g, ''), 10) || 0;
  const nb = parseInt(b.replace(/\D/g, ''), 10) || 0;
  if (na !== nb) return na - nb;
  return a.localeCompare(b);
}
