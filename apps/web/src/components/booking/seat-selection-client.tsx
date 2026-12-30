'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import {
  ArrowLeft,
  ArrowRight,
  BusFront,
  CalendarDays,
  Check,
  Clock,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  ShieldCheck,
  Timer,
  View,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type { ScheduleSeatDto, SeatMapDto, SeatStatus } from '@bustix/shared-types';
import { api, apiErrorMessage } from '@/lib/api';
import { guestSessionHeaders } from '@/lib/guest';
import { useSession } from '@/hooks/use-session';
import { useSeatSelection } from '@/stores/seat-selection-store';
import { useCountdown, useScheduleSocket } from '@/lib/socket';
import {
  cn,
  colomboDateString,
  formatDate,
  formatDuration,
  formatLKR,
  formatTime,
} from '@/lib/utils';
import type { CabinView } from '@/components/bus/cabin-3d';
import { SeatMap2D, SeatLegend } from '@/components/bus/seat-map-2d';
import { BusTypeBadge } from '@/components/bus/bus-bits';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Alert, EmptyState } from '@/components/ui/feedback';
import { Skeleton } from '@/components/ui/skeleton';

const Cabin3D = dynamic(() => import('@/components/bus/cabin-3d'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-royal-950 text-white/60">
      <span className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-gold-300" />
      <p className="text-xs font-semibold uppercase tracking-[0.2em]">Preparing the 3D cabin…</p>
    </div>
  ),
});

interface HoldResult {
  scheduleId: string;
  expiresAt: string;
  holdMinutes: number;
  holds: { seatId: string; seatNumber: string }[];
}

const VIEWS: { id: CabinView; label: string }[] = [
  { id: 'overview', label: 'Default' },
  { id: 'top', label: 'Top' },
  { id: 'front', label: 'Front' },
  { id: 'rear', label: 'Rear' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
];

export function SeatSelectionClient({
  scheduleId,
  initialPassengers,
}: {
  scheduleId: string;
  initialPassengers?: number;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useSession();
  const seatIds = useSeatSelection((s) => s.seatIds);
  const holdExpiresAt = useSeatSelection((s) => s.holdExpiresAt);
  const holdMinutes = useSeatSelection((s) => s.holdMinutes);
  const maxSeats = useSeatSelection((s) => s.maxSeats);
  const toggleSeatStore = useSeatSelection((s) => s.toggleSeat);
  const setHold = useSeatSelection((s) => s.setHold);

  const [view, setView] = useState<CabinView>('overview');
  const [resetSignal, setResetSignal] = useState(0);
  const [zoomCommand, setZoomCommand] = useState<{ direction: 'in' | 'out'; nonce: number } | null>(null);
  const [mode, setMode] = useState<'3d' | '2d'>('3d');
  const [webgl, setWebgl] = useState(true);
  const [holding, setHolding] = useState(false);

  useEffect(() => {
    try {
      const canvas = document.createElement('canvas');
      const ok = !!(window.WebGLRenderingContext && (canvas.getContext('webgl2') || canvas.getContext('webgl')));
      setWebgl(ok);
      if (!ok) setMode('2d');
    } catch {
      setWebgl(false);
      setMode('2d');
    }
  }, []);

  const queryKey = ['seat-map', scheduleId];
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey,
    queryFn: () => api<SeatMapDto>(`/schedules/${scheduleId}/seats`, { headers: guestSessionHeaders() }),
    refetchOnWindowFocus: true,
    staleTime: 5_000,
  });

  useEffect(() => {
    if (!data) return;
    const st = useSeatSelection.getState();
    if (st.scheduleId !== scheduleId) {
      st.setSchedule(scheduleId, { holdMinutes: data.holdMinutes, maxSeats: data.maxSeatsPerBooking });
    } else if (st.maxSeats !== data.maxSeatsPerBooking || st.holdMinutes !== data.holdMinutes) {
      st.setSchedule(scheduleId, { holdMinutes: data.holdMinutes, maxSeats: data.maxSeatsPerBooking });
    }
  }, [data, scheduleId]);

  const applySeatUpdates = (
    updates: { scheduleSeatId: string; seatId: string; status?: SeatStatus; passengerGender?: ScheduleSeatDto['passengerGender'] }[],
    heldByUserId?: string,
    fallbackStatus?: SeatStatus,
  ) => {
    if (updates.length === 0) return;
    const mine = new Set(useSeatSelection.getState().seatIds);
    queryClient.setQueryData<SeatMapDto>(queryKey, (old) => {
      if (!old) return old;
      const map = new Map(
        updates.map((u) => [u.scheduleSeatId, { ...u, status: u.status ?? fallbackStatus }]),
      );
      return {
        ...old,
        seats: old.seats.map((s) => {
          const u = map.get(s.scheduleSeatId);
          if (!u) return s;
          const nextStatus = u.status ?? s.status;
          if (nextStatus === 'HELD' && mine.has(s.seatId) && (!heldByUserId || heldByUserId === user?.id)) {
            return s;
          }
          return {
            ...s,
            status: nextStatus,
            passengerGender: nextStatus === 'BOOKED' ? (u.passengerGender ?? null) : null,
            heldByMe: nextStatus === 'HELD' ? (heldByUserId ? heldByUserId === user?.id : s.heldByMe) : false,
            heldUntil: nextStatus === 'BOOKED' || nextStatus === 'AVAILABLE' || nextStatus === 'BLOCKED' ? null : s.heldUntil,
          };
        }),
      };
    });
  };

  useScheduleSocket(scheduleId, {
    onSeatUpdate: (ev) => {
      const fallbackStatus: SeatStatus | undefined =
        ev.action === 'HELD' ? 'HELD' : ev.action === 'BOOKED' ? 'BOOKED' : ev.action ? 'AVAILABLE' : undefined;
      const updates = (
        ev.seats ??
        (ev.seat
          ? [ev.seat]
          : ev.scheduleSeatId && ev.seatId
            ? [{ scheduleSeatId: ev.scheduleSeatId, seatId: ev.seatId, status: ev.status }]
            : [])
      ).map((u) => ({ ...u, status: u.status ?? fallbackStatus }));
      if (updates.length === 0) {
        void refetch();
        return;
      }
      applySeatUpdates(updates, (ev as { heldByUserId?: string }).heldByUserId);
      const st = useSeatSelection.getState();
      const taken = updates.filter(
        (u) =>
          (u.status === 'BOOKED' || u.status === 'BLOCKED') && st.seatIds.includes(u.seatId),
      );
      if (taken.length > 0) {
        st.setSeats(st.seatIds.filter((id) => !taken.some((t) => t.seatId === id)));
        const numbers = taken.map((t) => data?.seats.find((s) => s.seatId === t.seatId)?.seatNumber ?? t.seatId);
        toast.error('Seats just taken', { description: `Seat ${numbers.join(', ')} was booked by another traveller and removed from your selection.` });
      }
    },
    onResync: () => {
      void refetch();
    },
  });

  const seats = data?.seats ?? [];
  const schedule = data?.schedule;

  useEffect(() => {
    if (!data) return;
    const st = useSeatSelection.getState();
    const invalid = st.seatIds.filter((id) => {
      const s = data.seats.find((x) => x.seatId === id);
      return !s || !(s.status === 'AVAILABLE' || (s.status === 'HELD' && s.heldByMe));
    });
    if (invalid.length > 0) {
      st.setSeats(st.seatIds.filter((id) => !invalid.includes(id)));
      const nums = invalid.map((id) => data.seats.find((s) => s.seatId === id)?.seatNumber ?? id);
      toast.message('Some seats are no longer available', { description: `Seat ${nums.join(', ')} was removed from your selection.` });
    }
  }, [data]);

  const countdown = useCountdown(holdExpiresAt);
  useEffect(() => {
    if (holdExpiresAt && countdown.expired) {
      setHold(null);
      toast.message('Your seat hold has expired', { description: 'Seats are available again — press continue to hold them afresh.' });
      void refetch();
    }
  }, [countdown.expired, holdExpiresAt, refetch, setHold]);

  const selectedSeats = useMemo(
    () => seats.filter((s) => seatIds.includes(s.seatId)).sort((a, b) => a.row - b.row || a.column - b.column),
    [seats, seatIds],
  );
  const selectedTotal = selectedSeats.reduce((sum, s) => sum + s.price, 0);

  const isSelectable = (seat: ScheduleSeatDto) => seat.status === 'AVAILABLE' || (seat.status === 'HELD' && seat.heldByMe);

  const toggleSeat = (seatId: string) => {
    const seat = seats.find((s) => s.seatId === seatId);
    if (!seat) return;
    const selected = seatIds.includes(seatId);
    if (!selected && !isSelectable(seat)) {
      toast.error(`Seat ${seat.seatNumber} is not available`);
      return;
    }
    if (!selected && holdExpiresAt && countdown.expired) {
      setHold(null);
    }
    const result = toggleSeatStore(seatId);
    if (result === 'max') {
      toast.error(`Up to ${maxSeats} seats per booking`, { description: 'Remove a seat before adding another.' });
    }
  };

  const removeSeat = (seatId: string) => toggleSeatStore(seatId);

  const zoom = (direction: 'in' | 'out') =>
    setZoomCommand((prev) => ({ direction, nonce: (prev?.nonce ?? 0) + 1 }));

  const goToCheckout = async () => {
    if (selectedSeats.length === 0) {
      toast.error('Choose at least one seat to continue');
      return;
    }
    setHolding(true);
    try {
      const res = await api<HoldResult>('/seat-locks/hold', {
        method: 'POST',
        headers: guestSessionHeaders(),
        body: { scheduleId, seatIds: selectedSeats.map((s) => s.seatId) },
      });
      setHold(res.expiresAt, res.holdMinutes);
      router.push('/checkout');
    } catch (e) {
      toast.error(apiErrorMessage(e));
      void refetch();
    } finally {
      setHolding(false);
    }
  };

  if (isLoading) {
    return (
      <div className="container py-8">
        <Skeleton className="h-5 w-40" />
        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
          <div className="space-y-4">
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-[480px] w-full rounded-2xl" />
          </div>
          <Skeleton className="h-[460px] w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (isError || !data || !schedule) {
    return (
      <div className="container py-16">
        <EmptyState
          icon={<BusFront />}
          title="We couldn't load this cabin"
          description={apiErrorMessage(error) || 'The schedule may have been removed.'}
          action={
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => void refetch()}>
                <RotateCcw className="h-4 w-4" /> Try again
              </Button>
              <Link href="/buses">
                <Button>Back to search</Button>
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  const route = schedule.route;
  const bus = schedule.bus;
  const travelDate = colomboDateString(new Date(schedule.departAt));
  const backHref = `/buses?${new URLSearchParams({
    from: route?.origin ?? '',
    to: route?.destination ?? '',
    date: travelDate,
    passengers: String(initialPassengers ?? Math.max(selectedSeats.length, 1)),
  }).toString()}`;

  const holdActive = Boolean(holdExpiresAt && !countdown.expired);

  return (
    <div className="bg-gradient-to-b from-royal-50/70 via-cream to-cream pb-28 lg:pb-16">
      <div className="container pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href={backHref} className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-ink/60 transition hover:text-royal-700">
            <ArrowLeft className="h-4 w-4" /> Back to departures
          </Link>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink/40">
            <span className={cn('h-1.5 w-1.5 rounded-full', isFetching ? 'animate-pulse bg-amber-400' : 'bg-emerald-500')} />
            {isFetching ? 'Syncing live seats…' : 'Live seat availability'}
          </span>
        </div>
      </div>

      <div className="container mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          {/* trip bar */}
          <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-espresso-900/10 bg-white px-4 py-4 shadow-card sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4 sm:px-5">
            <div className="flex min-w-0 items-center gap-3 sm:flex-1 sm:gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-royal-gradient text-white sm:h-12 sm:w-12">
                <BusFront className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="break-words text-base font-extrabold leading-snug text-ink sm:text-[17px]">
                    {route?.origin} <span className="text-royal-400">→</span> {route?.destination}
                  </h1>
                  {bus ? <BusTypeBadge busType={bus.busType} /> : null}
                </div>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] font-semibold text-ink/50 sm:text-xs">
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <CalendarDays className="h-3.5 w-3.5 shrink-0 text-royal-600" /> {formatDate(schedule.departAt, 'long')}
                  </span>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-royal-600" /> {formatTime(schedule.departAt)} – {formatTime(schedule.arriveAt)}
                  </span>
                  <span className="whitespace-nowrap">{formatDuration(schedule.durationMinutes)}</span>
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <Badge tone="royal">{schedule.availableSeats ?? seats.filter((s) => s.status === 'AVAILABLE').length} available</Badge>
              <Badge tone="neutral">{bus?.name ?? 'Coach'}</Badge>
            </div>
          </div>

          {/* viewer */}
          <div className="relative overflow-hidden rounded-2xl border border-espresso-900/10 bg-white shadow-card">
            <div className="border-b border-espresso-900/10 px-3 py-2.5 sm:px-4 sm:py-3">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex rounded-xl bg-espresso-900/[0.06] p-1" role="group" aria-label="Seat map mode">
                  <button
                    type="button"
                    aria-pressed={mode === '3d'}
                    onClick={() => setMode('3d')}
                    className={cn(
                      'min-h-[38px] rounded-lg px-3 text-xs font-bold transition sm:px-3.5',
                      mode === '3d' ? 'bg-white text-royal-800 shadow-sm' : 'text-ink/50 hover:text-ink',
                    )}
                  >
                    {webgl ? '3D Cabin' : '3D (unavailable)'}
                  </button>
                  <button
                    type="button"
                    aria-pressed={mode === '2d'}
                    onClick={() => setMode('2d')}
                    className={cn(
                      'min-h-[38px] rounded-lg px-3 text-xs font-bold transition sm:px-3.5',
                      mode === '2d' ? 'bg-white text-royal-800 shadow-sm' : 'text-ink/50 hover:text-ink',
                    )}
                  >
                    2D Plan
                  </button>
                </div>

                {mode === '3d' && webgl ? (
                  <div className="flex items-center gap-1" role="group" aria-label="3D camera zoom">
                    <button
                      type="button"
                      onClick={() => zoom('out')}
                      aria-label="Zoom out"
                      className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-espresso-900/10 text-ink/65 transition hover:border-royal-200 hover:bg-royal-50 hover:text-royal-800 active:scale-95"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => zoom('in')}
                      aria-label="Zoom in"
                      className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-espresso-900/10 text-ink/65 transition hover:border-royal-200 hover:bg-royal-50 hover:text-royal-800 active:scale-95"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                ) : null}
              </div>

              {mode === '3d' && webgl ? (
                <div className="no-scrollbar -mx-1 mt-2.5 flex items-center gap-1 overflow-x-auto px-1 pb-0.5">
                  {VIEWS.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      aria-pressed={view === v.id}
                      onClick={() => setView(v.id)}
                      className={cn(
                        'inline-flex min-h-[40px] shrink-0 items-center whitespace-nowrap rounded-lg px-3 text-[11.5px] font-bold transition',
                        view === v.id ? 'bg-royal-700 text-white shadow-sm' : 'text-ink/55 hover:bg-royal-50 hover:text-royal-800',
                      )}
                    >
                      {v.label}
                    </button>
                  ))}
                  <span className="mx-0.5 h-4 w-px shrink-0 bg-espresso-900/10" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => {
                      setView('overview');
                      setResetSignal((n) => n + 1);
                    }}
                    className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[11.5px] font-bold text-ink/55 transition hover:bg-royal-50 hover:text-royal-800"
                    aria-label="Reset camera"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Reset
                  </button>
                </div>
              ) : (
                <p className="mt-2 text-[11px] font-semibold text-ink/45">Tap a seat to select or deselect. Seat prices are shown on each seat.</p>
              )}
            </div>

            {mode === '3d' && webgl ? (
              <>
                <div className="relative h-[340px] w-full touch-none select-none overscroll-contain bg-royal-950 xs:h-[380px] sm:h-[480px] lg:h-[560px]">
                  <Cabin3D
                    layout={data.layout}
                    seats={seats}
                    selectedIds={seatIds}
                    onToggle={toggleSeat}
                    view={view}
                    resetSignal={resetSignal}
                    zoomCommand={zoomCommand}
                  />
                  <div className="pointer-events-none absolute left-3 top-3 max-w-[calc(100%-1.5rem)] rounded-xl border border-white/10 bg-royal-950/70 px-3 py-2 text-[10px] font-bold text-white/75 backdrop-blur sm:hidden">
                    Drag to rotate · Pinch to zoom
                  </div>
                  <div className="pointer-events-none absolute left-4 top-4 hidden rounded-xl border border-white/10 bg-royal-950/70 px-3 py-2 text-[10px] font-bold uppercase tracking-[0.16em] text-white/70 backdrop-blur sm:block">
                    {bus?.name ?? 'Bustix'} · {data.layout.rows} rows · {data.layout.template === 'LUXURY_2_1' ? '2 + 1' : '2 + 2'}
                  </div>
                  <div className="pointer-events-none absolute inset-x-3 bottom-3 hidden rounded-xl border border-white/10 bg-royal-950/70 px-3 py-2 backdrop-blur lg:block">
                    <SeatLegend className="[&_span]:text-white/65" />
                  </div>
                  <div className="pointer-events-none absolute right-4 top-4 hidden rounded-xl border border-white/10 bg-royal-950/70 px-3 py-2 text-[10px] font-semibold text-white/60 backdrop-blur lg:block">
                    Front of bus is at the far end · Drag to rotate · Scroll to zoom
                  </div>
                </div>
                <div className="border-t border-white/10 bg-royal-950 px-4 py-3 lg:hidden">
                  <SeatLegend className="[&_span]:text-white/70" />
                </div>
              </>
            ) : (
              <div className="bg-gradient-to-b from-espresso-50/70 to-white p-3 sm:p-6">
                {!webgl ? (
                  <Alert tone="info" className="mb-4">
                    3D view is not supported in this browser, so we switched to the 2D cabin plan.
                  </Alert>
                ) : null}
                <SeatMap2D
                  layout={data.layout}
                  seats={seats}
                  selectedIds={seatIds}
                  onToggle={toggleSeat}
                  interactive
                />
                <div className="mt-4 border-t border-dashed border-espresso-900/10 pt-3.5 sm:mt-5 sm:pt-4">
                  <SeatLegend className="justify-center" />
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-espresso-900/10 bg-white/70 px-5 py-3.5 text-xs font-semibold text-ink/55">
            <span className="inline-flex items-center gap-1.5">
              <Timer className="h-3.5 w-3.5 text-royal-600" /> Seats held {data.holdMinutes} min while you pay
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-royal-600" /> Up to {data.maxSeatsPerBooking} seats per booking
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-royal-600" /> {route?.name}
            </span>
          </div>
        </div>

        {/* summary panel */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border border-espresso-900/10 bg-white p-4 shadow-card sm:p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-extrabold text-ink sm:text-lg">Your selection</h2>
              <Badge tone="royal">
                {selectedSeats.length}/{maxSeats}
              </Badge>
            </div>

            {initialPassengers && selectedSeats.length < initialPassengers ? (
              <p className="mt-3 rounded-xl bg-gold-50 px-3 py-2 text-xs font-semibold text-gold-900">
                Searching for {initialPassengers} passenger{initialPassengers > 1 ? 's' : ''} — pick {initialPassengers - selectedSeats.length} more seat
                {initialPassengers - selectedSeats.length === 1 ? '' : 's'} or continue with fewer.
              </p>
            ) : null}

            <div className="mt-4 min-h-[72px]">
              {selectedSeats.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-espresso-900/15 bg-espresso-50/50 px-4 py-6 text-center">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-royal-500 shadow-sm">
                    <BusFront className="h-5 w-5" />
                  </span>
                  <p className="mt-2.5 text-sm font-bold text-ink/70">No seats selected yet</p>
                  <p className="mt-1 text-xs leading-relaxed text-ink/45">
                    Tap a seat in the {mode === '3d' && webgl ? '3D cabin' : '2D plan'} to add it to your booking.
                  </p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {selectedSeats.map((s) => (
                    <li key={s.scheduleSeatId} className="flex items-center justify-between gap-2 rounded-xl border border-royal-200/70 bg-royal-50/60 px-3 py-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-royal-700 text-xs font-extrabold text-white">
                          {s.seatNumber}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-ink">
                            {s.category === 'PREMIUM' ? 'Premium single seat' : 'Standard seat'}
                          </p>
                          <p className="text-[10.5px] font-semibold text-ink/45">
                            Row {s.row} · {s.side === 'LEFT' ? 'Left' : 'Right'} side
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-extrabold text-ink">{formatLKR(s.price)}</span>
                        <button
                          type="button"
                          onClick={() => removeSeat(s.seatId)}
                          aria-label={`Remove seat ${s.seatNumber}`}
                          className="-mr-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-ink/40 transition hover:bg-white hover:text-rose-600"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="mt-5 space-y-2 border-t border-dashed border-espresso-900/10 pt-4 text-sm">
              <div className="flex items-center justify-between text-ink/60">
                <span>
                  Seats {selectedSeats.length > 0 ? `(×${selectedSeats.length})` : ''}
                </span>
                <span className="font-semibold text-ink">{formatLKR(selectedTotal)}</span>
              </div>
              <div className="flex items-center justify-between text-xs text-ink/45">
                <span>Booking fee &amp; promos</span>
                <span>Calculated at checkout</span>
              </div>
              <div className="flex items-center justify-between border-t border-espresso-900/10 pt-3">
                <span className="font-bold text-ink">Estimated total</span>
                <span className="font-display text-2xl font-semibold text-royal-900">{formatLKR(selectedTotal)}</span>
              </div>
            </div>

            {holdActive ? (
              <div className="mt-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5">
                <span className="inline-flex items-center gap-2 text-xs font-bold text-emerald-800">
                  <Timer className="h-4 w-4" /> Seats held for you
                </span>
                <span className="font-mono text-sm font-extrabold text-emerald-900">{countdown.label}</span>
              </div>
            ) : holdExpiresAt ? (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-800">
                Hold expired — continue to hold these seats again.
              </div>
            ) : null}

            <Button size="lg" className="mt-5 w-full" onClick={goToCheckout} loading={holding} disabled={selectedSeats.length === 0}>
              Continue to checkout
              <ArrowRight className="h-4 w-4" />
            </Button>
            <p className="mt-3 flex items-start gap-2 text-[11px] leading-relaxed text-ink/45">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-royal-500" />
              Your seats are locked the moment you continue, so nobody else can book them while you fill in passenger details.
            </p>

            <div className="mt-5 rounded-xl bg-espresso-50/70 p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/40">On this trip</p>
              <div className="mt-2.5 space-y-2 text-xs font-semibold text-ink/65">
                <p className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 text-emerald-600" /> Instant QR e-ticket after payment
                </p>
                <p className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 text-emerald-600" /> Free cancellation while pending
                </p>
                <p className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 text-emerald-600" /> Secure PayHere / sandbox checkout
                </p>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* mobile sticky bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-espresso-900/10 bg-white/95 px-4 py-3 shadow-[0_-12px_30px_-18px_rgba(46,21,72,0.5)] backdrop-blur-lg safe-bottom lg:hidden">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-[11px] font-bold uppercase tracking-wider text-ink/45">
              {selectedSeats.length === 0
                ? 'No seats selected'
                : `${selectedSeats.length} seat${selectedSeats.length > 1 ? 's' : ''} · ${selectedSeats.map((s) => s.seatNumber).join(', ')}`}
            </p>
            <p className="font-display text-xl font-semibold leading-tight text-royal-900">{formatLKR(selectedTotal)}</p>
          </div>
          <Button onClick={goToCheckout} loading={holding} disabled={selectedSeats.length === 0} className="shrink-0">
            Continue <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
