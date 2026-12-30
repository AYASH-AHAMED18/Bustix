'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { SeatLayoutMetaDto, ScheduleSeatDto } from '@bustix/shared-types';
import { cn, formatLKR } from '@/lib/utils';
import { SeatPassengerTooltipCard, passengerGenderText } from './seat-passenger-tooltip';

export interface SeatMap2DProps {
  layout: SeatLayoutMetaDto;
  seats: ScheduleSeatDto[];
  selectedIds: string[];
  onToggle?: (seatId: string) => void;
  interactive?: boolean;
  compact?: boolean;
  showPrice?: boolean;
  className?: string;
}

interface TooltipRect {
  top: number;
  bottom: number;
  left: number;
  width: number;
  height: number;
}

const TOOLTIP_ID = 'seat-passenger-tooltip';
const TOOLTIP_WIDTH = 218;
const VIEWPORT_PADDING = 12;
const TOOLTIP_GAP = 10;
const TOOLTIP_FADE_MS = 160;

function readRect(el: HTMLElement): TooltipRect {
  const r = el.getBoundingClientRect();
  return { top: r.top, bottom: r.bottom, left: r.left, width: r.width, height: r.height };
}

export function seatTileClass(
  seat: ScheduleSeatDto,
  selected: boolean,
  interactive: boolean,
): string {
  const heldByMe = seat.status === 'HELD' && seat.heldByMe;
  if (selected) {
    return 'border-royal-700 bg-royal-600 text-white shadow-[0_8px_18px_-8px_rgba(86,43,127,0.85)] ring-2 ring-royal-300';
  }
  if (heldByMe || seat.status === 'HELD') return 'border-amber-400 bg-amber-300/80 text-amber-950';
  if (seat.status === 'BOOKED') return 'border-rose-500 bg-rose-500/10 text-rose-700';
  if (seat.status === 'BLOCKED') return 'border-espresso-900/10 bg-espresso-900/[0.06] text-ink/20';
  return cn(
    'border-emerald-500 bg-emerald-100 text-emerald-900',
    seat.category === 'PREMIUM' && 'border-gold-500 bg-emerald-100 text-emerald-950',
    interactive && 'hover:border-royal-400 hover:bg-royal-50 hover:text-royal-900',
  );
}

export function SeatMap2D({ layout, seats, selectedIds, onToggle, interactive = true, compact = false, showPrice = true, className }: SeatMap2DProps) {
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const { lengthM, widthM } = layout;
  const seatWidthPct = (0.44 / widthM) * 100;
  const seatHeightPct = (0.8 / lengthM) * 100;
  const ordered = useMemo(() => [...seats].sort((a, b) => a.row - b.row || a.column - b.column), [seats]);

  const [tooltipSeatId, setTooltipSeatId] = useState<string | null>(null);
  const [tooltipRect, setTooltipRect] = useState<TooltipRect | null>(null);
  const [tooltipVisible, setTooltipVisible] = useState(false);
  const [pinnedSeatId, setPinnedSeatId] = useState<string | null>(null);
  const tooltipSeatIdRef = useRef<string | null>(null);
  const anchorRef = useRef<HTMLElement | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openFrameRef = useRef<number | null>(null);
  const pointerTypeRef = useRef('');

  const openTooltip = useCallback((seatId: string, anchor: HTMLElement) => {
    if (hideTimerRef.current !== null) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    const isChanging = tooltipSeatIdRef.current !== seatId;
    tooltipSeatIdRef.current = seatId;
    anchorRef.current = anchor;
    setTooltipSeatId(seatId);
    setTooltipRect(readRect(anchor));
    if (openFrameRef.current !== null) cancelAnimationFrame(openFrameRef.current);
    if (isChanging) {
      setTooltipVisible(false);
      openFrameRef.current = requestAnimationFrame(() => {
        openFrameRef.current = requestAnimationFrame(() => {
          setTooltipVisible(true);
          openFrameRef.current = null;
        });
      });
    } else {
      setTooltipVisible(true);
    }
  }, []);

  const closeTooltip = useCallback(() => {
    if (openFrameRef.current !== null) {
      cancelAnimationFrame(openFrameRef.current);
      openFrameRef.current = null;
    }
    setPinnedSeatId(null);
    setTooltipVisible(false);
    if (hideTimerRef.current !== null) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      tooltipSeatIdRef.current = null;
      anchorRef.current = null;
      setTooltipSeatId(null);
      setTooltipRect(null);
      hideTimerRef.current = null;
    }, TOOLTIP_FADE_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current !== null) clearTimeout(hideTimerRef.current);
      if (openFrameRef.current !== null) cancelAnimationFrame(openFrameRef.current);
    };
  }, []);

  useEffect(() => {
    if (!tooltipSeatId) return;
    const seat = ordered.find((s) => s.seatId === tooltipSeatId);
    if (seat && seat.status === 'BOOKED') return;
    if (hideTimerRef.current !== null) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (openFrameRef.current !== null) {
      cancelAnimationFrame(openFrameRef.current);
      openFrameRef.current = null;
    }
    tooltipSeatIdRef.current = null;
    anchorRef.current = null;
    setPinnedSeatId(null);
    setTooltipVisible(false);
    setTooltipSeatId(null);
    setTooltipRect(null);
  }, [ordered, tooltipSeatId]);

  useEffect(() => {
    if (!tooltipSeatId) return;
    const updateRect = () => {
      const anchor = anchorRef.current;
      if (!anchor || !anchor.isConnected) {
        setPinnedSeatId(null);
        setTooltipVisible(false);
        setTooltipSeatId(null);
        setTooltipRect(null);
        tooltipSeatIdRef.current = null;
        anchorRef.current = null;
        return;
      }
      setTooltipRect(readRect(anchor));
    };
    window.addEventListener('scroll', updateRect, true);
    window.addEventListener('resize', updateRect);
    return () => {
      window.removeEventListener('scroll', updateRect, true);
      window.removeEventListener('resize', updateRect);
    };
  }, [tooltipSeatId]);

  useEffect(() => {
    if (!pinnedSeatId) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (target?.closest('[data-seat-info-anchor]')) return;
      closeTooltip();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [pinnedSeatId, closeTooltip]);

  const activeTooltipSeat = tooltipSeatId
    ? ordered.find((s) => s.seatId === tooltipSeatId && s.status === 'BOOKED')
    : undefined;

  let tooltipPortal: React.ReactNode = null;
  if (activeTooltipSeat && tooltipRect && typeof document !== 'undefined') {
    const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 768;
    const left = Math.min(
      Math.max(tooltipRect.left + tooltipRect.width / 2 - TOOLTIP_WIDTH / 2, VIEWPORT_PADDING),
      Math.max(VIEWPORT_PADDING, viewportWidth - TOOLTIP_WIDTH - VIEWPORT_PADDING),
    );
    const placeBelow = tooltipRect.top < 160;
    const top = placeBelow
      ? Math.min(tooltipRect.bottom + TOOLTIP_GAP, Math.max(VIEWPORT_PADDING, viewportHeight - 156))
      : Math.max(VIEWPORT_PADDING, tooltipRect.top - TOOLTIP_GAP);
    tooltipPortal = createPortal(
      <div
        className="pointer-events-none fixed z-[100]"
        style={{
          left,
          top,
          width: TOOLTIP_WIDTH,
          transform: placeBelow ? 'none' : 'translateY(-100%)',
        }}
      >
        <div
          className={cn(
            'transition-[opacity,transform] duration-150 ease-out',
            placeBelow ? 'origin-top' : 'origin-bottom',
            tooltipVisible ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-1 scale-95 opacity-0',
          )}
        >
          <SeatPassengerTooltipCard
            id={TOOLTIP_ID}
            seatNumber={activeTooltipSeat.seatNumber}
            passengerGender={activeTooltipSeat.passengerGender}
          />
        </div>
      </div>,
      document.body,
    );
  }

  return (
    <div
      className={cn(
        'relative mx-auto w-full overflow-hidden rounded-[26px] border border-espresso-900/10 bg-gradient-to-b from-espresso-50 to-white shadow-inner',
        compact ? 'max-w-[300px]' : 'max-w-[420px]',
        className,
      )}
      style={{ aspectRatio: `${widthM + 0.5} / ${lengthM + 1.2}` }}
    >
      {/* windshield / front */}
      <div
        className={cn(
          'absolute inset-x-[10%] top-[1%] flex items-center justify-between rounded-b-[18px] border border-espresso-900/10 bg-royal-950 px-3 text-white',
          compact ? 'h-[4%] text-[8px]' : 'h-[5%] text-[10px]',
        )}
      >
        <span className="font-bold uppercase tracking-[0.18em] text-gold-300">Front</span>
        <span className="opacity-60">Driver</span>
      </div>
      {/* aisle */}
      <div className="absolute bottom-[3%] left-1/2 top-[6%] w-px -translate-x-1/2 border-l border-dashed border-espresso-900/15" />
      {/* side windows */}
      <div className="absolute bottom-[4%] left-[2.5%] top-[6%] w-[2.5%] rounded-full bg-royal-200/40" />
      <div className="absolute bottom-[4%] right-[2.5%] top-[6%] w-[2.5%] rounded-full bg-royal-200/40" />

      {ordered.map((seat) => {
        const selected = selectedSet.has(seat.seatId);
        const leftPct = ((seat.x + widthM / 2) / widthM) * 100;
        const topPct = ((seat.z + lengthM / 2) / lengthM) * 100;
        const heldByMe = seat.status === 'HELD' && seat.heldByMe;
        const clickable = interactive && (seat.status === 'AVAILABLE' || heldByMe);
        const booked = seat.status === 'BOOKED';
        const title = `Seat ${seat.seatNumber} · ${seat.category === 'PREMIUM' ? 'Premium' : 'Standard'}${showPrice ? ` · ${formatLKR(seat.price)}` : ''} · ${
          selected ? 'Selected' : heldByMe ? 'Held by you' : seat.status.toLowerCase()
        }`;
        const accessibleLabel = booked ? `${title} · ${passengerGenderText(seat.passengerGender)}` : title;
        return (
          <button
            key={seat.scheduleSeatId}
            type="button"
            title={booked ? undefined : title}
            aria-label={accessibleLabel}
            aria-pressed={selected}
            aria-disabled={!clickable && !booked}
            aria-describedby={booked && tooltipVisible && tooltipSeatId === seat.seatId ? TOOLTIP_ID : undefined}
            tabIndex={clickable || booked ? 0 : -1}
            data-seat-info-anchor="true"
            data-seat-number={seat.seatNumber}
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse' && booked) {
                if (pinnedSeatId && pinnedSeatId !== seat.seatId) setPinnedSeatId(null);
                openTooltip(seat.seatId, e.currentTarget);
              }
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === 'mouse' && booked && pinnedSeatId !== seat.seatId) closeTooltip();
            }}
            onPointerDown={(e) => {
              pointerTypeRef.current = e.pointerType;
            }}
            onFocus={(e) => {
              if (booked) openTooltip(seat.seatId, e.currentTarget);
            }}
            onBlur={() => {
              if (booked && pinnedSeatId !== seat.seatId) closeTooltip();
            }}
            onClick={(e) => {
              if (clickable) {
                closeTooltip();
                onToggle?.(seat.seatId);
                return;
              }
              if (booked) {
                const touchActivation =
                  e.detail !== 0 && (pointerTypeRef.current === 'touch' || pointerTypeRef.current === 'pen');
                if (touchActivation) {
                  if (pinnedSeatId === seat.seatId) {
                    closeTooltip();
                  } else {
                    setPinnedSeatId(seat.seatId);
                    openTooltip(seat.seatId, e.currentTarget);
                  }
                } else if (pinnedSeatId === seat.seatId) {
                  closeTooltip();
                } else {
                  openTooltip(seat.seatId, e.currentTarget);
                }
                return;
              }
              if (pinnedSeatId) closeTooltip();
            }}
            className={cn(
              'absolute flex flex-col items-center justify-center gap-0 rounded-[7px] border font-extrabold leading-none transition-all duration-150',
              compact ? 'text-[9px]' : 'text-[12px] sm:text-[13px]',
              seatTileClass(seat, selected, interactive),
              clickable && 'cursor-pointer active:scale-95',
              booked && 'cursor-help',
              !clickable && !booked && 'cursor-not-allowed',
            )}
            style={{
              left: `${leftPct}%`,
              top: `${topPct}%`,
              width: `${seatWidthPct}%`,
              height: `${seatHeightPct}%`,
              transform: 'translate(-50%, -50%)',
            }}
          >
            {!compact && seat.category === 'PREMIUM' && seat.status === 'AVAILABLE' && !selected ? (
              <span aria-hidden="true" className="absolute left-[7%] top-[6%] text-[9px] leading-none text-gold-700 sm:text-[10px]">
                ★
              </span>
            ) : null}
            {!compact ? (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute right-[7%] top-[6%] text-[9px] leading-none sm:text-[10px]',
                  selected && 'text-white',
                  !selected && (heldByMe || seat.status === 'HELD') && 'text-amber-950',
                  !selected && booked && 'text-rose-700',
                  !selected && seat.status === 'BLOCKED' && 'text-ink/30',
                )}
              >
                {selected ? '✓' : booked ? '×' : seat.status === 'HELD' ? '•' : seat.status === 'BLOCKED' ? '–' : ''}
              </span>
            ) : null}
            <span className={cn(compact ? '' : 'mt-[16%]', selected && 'text-white')}>{seat.seatNumber}</span>
            {!compact && showPrice ? (
              <span className={cn('mt-[6%] text-[9px] font-bold opacity-65 sm:text-[10px]', selected && 'text-white/85')}>
                {Math.round(seat.price / 100) / 10}k
              </span>
            ) : null}
          </button>
        );
      })}
      {tooltipPortal}
    </div>
  );
}

export function SeatLegend({ className }: { className?: string }) {
  const items: { label: string; swatch: string; glyph?: string; glyphClass?: string }[] = [
    { label: 'Available', swatch: 'border-emerald-500 bg-emerald-100' },
    { label: 'Selected', swatch: 'border-royal-700 bg-royal-600', glyph: '✓', glyphClass: 'text-white' },
    { label: 'Your hold', swatch: 'border-amber-400 bg-amber-300 ring-2 ring-amber-200', glyph: '•', glyphClass: 'text-amber-950' },
    { label: 'Held', swatch: 'border-amber-400 bg-amber-300', glyph: '•', glyphClass: 'text-amber-950' },
    { label: 'Booked', swatch: 'border-rose-500 bg-rose-500/15', glyph: '×', glyphClass: 'text-rose-700' },
    { label: 'Premium', swatch: 'border-gold-500 bg-emerald-100', glyph: '★', glyphClass: 'text-gold-700' },
  ];
  return (
    <div className={cn('flex flex-wrap items-center gap-x-4 gap-y-2', className)}>
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink/60">
          <span
            aria-hidden="true"
            className={cn(
              'inline-flex h-4 w-4 items-center justify-center rounded-[4px] border text-[9px] font-extrabold leading-none',
              i.swatch,
              i.glyphClass,
            )}
          >
            {i.glyph ?? ''}
          </span>
          {i.label}
        </span>
      ))}
    </div>
  );
}
