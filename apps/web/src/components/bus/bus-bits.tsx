import {
  AirVent,
  Armchair,
  Bed,
  Camera,
  Coffee,
  CupSoda,
  Lightbulb,
  Luggage,
  Plug,
  Snowflake,
  Tv,
  Wifi,
  Wind,
  type LucideIcon,
} from 'lucide-react';
import type { BookingStatus, BusType, PaymentStatus } from '@bustix/shared-types';
import { Badge } from '@/components/ui/badge';
import { BUS_TYPE_LABELS, bookingStatusTone, paymentStatusTone, statusLabel } from '@/lib/utils';

const ICON_MAP: Record<string, LucideIcon> = {
  snowflake: Snowflake,
  'air conditioning': AirVent,
  ac: AirVent,
  wifi: Wifi,
  plug: Plug,
  'usb charging': Plug,
  armchair: Armchair,
  'reclining seats': Armchair,
  lightbulb: Lightbulb,
  'reading light': Lightbulb,
  tv: Tv,
  entertainment: Tv,
  'cup-soda': CupSoda,
  refreshments: CupSoda,
  coffee: Coffee,
  luggage: Luggage,
  'luggage space': Luggage,
  camera: Camera,
  cctv: Camera,
  bed: Bed,
  blanket: Bed,
  toilet: Wind,
  'on-board toilet': Wind,
};

export function AmenityIcon({ name, icon, className }: { name: string; icon?: string | null; className?: string }) {
  const byIcon = icon ? ICON_MAP[icon.toLowerCase()] : undefined;
  const byName = ICON_MAP[name.toLowerCase()];
  const Icon = byIcon ?? byName ?? Snowflake;
  return <Icon className={className ?? 'h-4 w-4'} />;
}

const BUS_TYPE_TONE: Record<BusType, 'neutral' | 'royal' | 'gold' | 'info' | 'success'> = {
  NORMAL: 'neutral',
  SEMI_LUXURY: 'info',
  LUXURY: 'gold',
  AC_SEMI_LUXURY: 'success',
  AC_LUXURY: 'royal',
};

export function BusTypeBadge({ busType, className }: { busType: BusType; className?: string }) {
  return (
    <Badge tone={BUS_TYPE_TONE[busType]} className={className}>
      {BUS_TYPE_LABELS[busType]}
    </Badge>
  );
}

export function BookingStatusBadge({ status, className }: { status: BookingStatus; className?: string }) {
  return (
    <Badge tone={bookingStatusTone(status)} className={className}>
      {statusLabel(status)}
    </Badge>
  );
}

export function PaymentStatusBadge({ status, className }: { status: PaymentStatus; className?: string }) {
  return (
    <Badge tone={paymentStatusTone(status)} className={className}>
      {statusLabel(status)}
    </Badge>
  );
}

export function ScheduleStatusBadge({ status }: { status: string }) {
  const tone = status === 'SCHEDULED' ? 'success' : status === 'CANCELLED' ? 'danger' : 'neutral';
  return <Badge tone={tone}>{statusLabel(status)}</Badge>;
}

export function UserStatusBadge({ status }: { status: string }) {
  const tone = status === 'ACTIVE' ? 'success' : status === 'SUSPENDED' ? 'danger' : 'neutral';
  return <Badge tone={tone}>{statusLabel(status)}</Badge>;
}

export function busVisualClass(busType: BusType): string {
  switch (busType) {
    case 'LUXURY':
      return 'from-royal-950 via-royal-800 to-espresso-800';
    case 'AC_LUXURY':
      return 'from-royal-900 via-royal-700 to-royal-500';
    case 'AC_SEMI_LUXURY':
      return 'from-espresso-900 via-espresso-700 to-gold-600';
    case 'SEMI_LUXURY':
      return 'from-espresso-800 via-espresso-600 to-espresso-400';
    default:
      return 'from-royal-800 via-espresso-700 to-espresso-500';
  }
}
