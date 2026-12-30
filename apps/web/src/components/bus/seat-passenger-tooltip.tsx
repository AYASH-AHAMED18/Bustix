'use client';

import { UserRound } from 'lucide-react';
import type { PassengerGender } from '@bustix/shared-types';
import { cn } from '@/lib/utils';

export function passengerGenderText(gender: PassengerGender | null | undefined): string {
  if (gender === 'MALE') return 'Male passenger';
  if (gender === 'FEMALE') return 'Female passenger';
  return 'Gender information unavailable';
}

export function SeatPassengerTooltipCard({
  seatNumber,
  passengerGender,
  id,
  className,
}: {
  seatNumber: string;
  passengerGender: PassengerGender | null | undefined;
  id?: string;
  className?: string;
}) {
  const known = passengerGender === 'MALE' || passengerGender === 'FEMALE';
  return (
    <div
      id={id}
      role="tooltip"
      className={cn(
        'w-[218px] rounded-2xl border border-espresso-900/10 bg-white p-3.5 text-left shadow-[0_18px_48px_-16px_rgba(23,18,33,0.45)]',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-ink/40">Seat {seatNumber}</p>
        <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-[0.12em] text-rose-700">
          Booked
        </span>
      </div>
      <div className="mt-2.5 flex items-center gap-2.5">
        <span
          className={cn(
            'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl',
            known ? 'bg-royal-50 text-royal-700' : 'bg-espresso-900/[0.05] text-ink/40',
          )}
        >
          <UserRound className="h-4 w-4" aria-hidden="true" />
        </span>
        <p className={cn('text-[13px] font-extrabold leading-snug', known ? 'text-ink' : 'text-ink/60')}>
          {passengerGenderText(passengerGender)}
        </p>
      </div>
      <p className="mt-2 text-[10.5px] font-medium leading-relaxed text-ink/45">
        {known
          ? 'Provided by the passenger when booking this seat.'
          : 'This passenger did not share gender details for this seat.'}
      </p>
    </div>
  );
}
