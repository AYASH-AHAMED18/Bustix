import type { Metadata } from 'next';
import { SeatSelectionClient } from '@/components/booking/seat-selection-client';

export const metadata: Metadata = { title: 'Choose your seat' };

export default function SeatSelectionPage({
  params,
  searchParams,
}: {
  params: { scheduleId: string };
  searchParams: { passengers?: string };
}) {
  const passengers = parseInt(searchParams.passengers ?? '', 10);
  return <SeatSelectionClient scheduleId={params.scheduleId} initialPassengers={Number.isFinite(passengers) && passengers > 0 ? passengers : undefined} />;
}
