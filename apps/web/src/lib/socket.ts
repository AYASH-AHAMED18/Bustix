'use client';

import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { BookingDto, NotificationDto, PassengerGender } from '@bustix/shared-types';

let socketSingleton: Socket | null = null;

export function getRealtimeSocket(): Socket | null {
  if (typeof window === 'undefined') return null;
  if (!socketSingleton) {
    const url = process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4000';
    socketSingleton = io(`${url}/realtime`, {
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 8000,
    });
  }
  return socketSingleton;
}

export interface SeatUpdateSeat {
  scheduleSeatId: string;
  seatId: string;
  status: 'AVAILABLE' | 'HELD' | 'BOOKED' | 'BLOCKED';
  passengerGender?: PassengerGender | null;
}

export interface SeatUpdateEvent {
  scheduleId: string;
  action?: 'HELD' | 'RELEASED' | 'EXPIRED' | 'BOOKED';
  scheduleSeatId?: string;
  seatId?: string;
  status?: 'AVAILABLE' | 'HELD' | 'BOOKED' | 'BLOCKED';
  passengerGender?: PassengerGender | null;
  seat?: SeatUpdateSeat;
  seats?: SeatUpdateSeat[];
  heldUntil?: string | null;
  expiresAt?: string | null;
}

export interface BookingUpdateEvent {
  bookingId: string;
  status?: string;
  booking?: Partial<BookingDto>;
}

export function useScheduleSocket(
  scheduleId: string | null | undefined,
  handlers: {
    onSeatUpdate?: (event: SeatUpdateEvent) => void;
    onBookingUpdate?: (event: BookingUpdateEvent) => void;
    onResync?: () => void;
  },
) {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!scheduleId) return;
    const socket = getRealtimeSocket();
    if (!socket) return;
    const join = () => socket.emit('schedule:join', { scheduleId });
    const onConnect = () => join();
    const onSeat = (event: SeatUpdateEvent) => {
      if (event.scheduleId && event.scheduleId !== scheduleId) return;
      handlersRef.current.onSeatUpdate?.(event);
    };
    const onBooking = (event: BookingUpdateEvent) => {
      handlersRef.current.onBookingUpdate?.(event);
    };
    const onResyncEvent = () => handlersRef.current.onResync?.();

    if (socket.connected) join();
    socket.on('connect', onConnect);
    socket.on('seat:update', onSeat);
    socket.on('booking:update', onBooking);
    socket.on('schedule:resync', onResyncEvent);
    return () => {
      socket.emit('schedule:leave', { scheduleId });
      socket.off('connect', onConnect);
      socket.off('seat:update', onSeat);
      socket.off('booking:update', onBooking);
      socket.off('schedule:resync', onResyncEvent);
    };
  }, [scheduleId]);
}

export function useNotificationSocket(onNotification: (n: NotificationDto) => void, enabled = true) {
  const cbRef = useRef(onNotification);
  cbRef.current = onNotification;

  useEffect(() => {
    if (!enabled) return;
    const socket = getRealtimeSocket();
    if (!socket) return;
    const onConnect = () => socket.emit('notifications:subscribe');
    const handler = (payload: NotificationDto) => cbRef.current(payload);
    if (socket.connected) onConnect();
    socket.on('connect', onConnect);
    socket.on('notification:new', handler);
    return () => {
      socket.off('connect', onConnect);
      socket.off('notification:new', handler);
    };
  }, [enabled]);
}

/** Countdown helper returning seconds remaining until an ISO timestamp. */
export function useCountdown(targetIso: string | null | undefined) {
  const [remaining, setRemaining] = useState<number>(() =>
    targetIso ? Math.max(0, Math.floor((new Date(targetIso).getTime() - Date.now()) / 1000)) : 0,
  );

  useEffect(() => {
    if (!targetIso) {
      setRemaining(0);
      return;
    }
    const tick = () => {
      setRemaining(Math.max(0, Math.floor((new Date(targetIso).getTime() - Date.now()) / 1000)));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [targetIso]);

  const mm = String(Math.floor(remaining / 60)).padStart(2, '0');
  const ss = String(remaining % 60).padStart(2, '0');
  return { remaining, expired: remaining <= 0, label: `${mm}:${ss}` };
}
