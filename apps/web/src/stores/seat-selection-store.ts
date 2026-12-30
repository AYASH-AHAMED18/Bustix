'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export interface SeatSelectionState {
  scheduleId: string | null;
  seatIds: string[];
  holdExpiresAt: string | null;
  holdMinutes: number;
  maxSeats: number;
  setSchedule: (scheduleId: string, meta?: { holdMinutes?: number; maxSeats?: number }) => void;
  toggleSeat: (seatId: string) => 'added' | 'removed' | 'max' | 'noop';
  setSeats: (seatIds: string[]) => void;
  setHold: (expiresAt: string | null, holdMinutes?: number) => void;
  setMaxSeats: (maxSeats: number) => void;
  reset: (scheduleId?: string) => void;
}

export const useSeatSelection = create<SeatSelectionState>()(
  persist(
    (set, get) => ({
      scheduleId: null,
      seatIds: [],
      holdExpiresAt: null,
      holdMinutes: 10,
      maxSeats: 6,
      setSchedule: (scheduleId, meta) =>
        set((state) => {
          if (state.scheduleId === scheduleId) {
            return {
              holdMinutes: meta?.holdMinutes ?? state.holdMinutes,
              maxSeats: meta?.maxSeats ?? state.maxSeats,
            };
          }
          return {
            scheduleId,
            seatIds: [],
            holdExpiresAt: null,
            holdMinutes: meta?.holdMinutes ?? state.holdMinutes,
            maxSeats: meta?.maxSeats ?? state.maxSeats,
          };
        }),
      toggleSeat: (seatId) => {
        const { seatIds, maxSeats, scheduleId } = get();
        if (!scheduleId) return 'noop';
        if (seatIds.includes(seatId)) {
          set({ seatIds: seatIds.filter((id) => id !== seatId) });
          return 'removed';
        }
        if (seatIds.length >= maxSeats) return 'max';
        set({ seatIds: [...seatIds, seatId] });
        return 'added';
      },
      setSeats: (seatIds) => set({ seatIds: seatIds.slice(0, get().maxSeats) }),
      setHold: (holdExpiresAt, holdMinutes) =>
        set((state) => ({ holdExpiresAt, holdMinutes: holdMinutes ?? state.holdMinutes })),
      setMaxSeats: (maxSeats) => set({ maxSeats }),
      reset: (scheduleId) => set({ scheduleId: scheduleId ?? null, seatIds: [], holdExpiresAt: null }),
    }),
    {
      name: 'bustix-seat-selection',
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({
        scheduleId: state.scheduleId,
        seatIds: state.seatIds,
        holdExpiresAt: state.holdExpiresAt,
        holdMinutes: state.holdMinutes,
        maxSeats: state.maxSeats,
      }),
    },
  ),
);
