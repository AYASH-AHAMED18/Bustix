import type { PrismaService } from '../../database/prisma.service';
import type { PricingService } from '../pricing/pricing.service';
import type { SettingsService } from '../settings/settings.service';
import type { SeatLayoutService } from '../seat-layout/seat-layout.service';
import { SeatInventoryService } from './seat-inventory.service';

jest.mock('../schedules/schedules.mapper', () => ({
  scheduleDetailsInclude: {},
  toScheduleDto: (schedule: { id: string }) => ({ id: schedule.id }),
}));

type SeatStatus = 'AVAILABLE' | 'HELD' | 'BOOKED' | 'BLOCKED';

function buildSeatRow({
  id,
  status,
  gender,
  activeHold,
}: {
  id: string;
  status: SeatStatus;
  gender?: string | null;
  activeHold?: boolean;
}) {
  return {
    id,
    scheduleId: 'schedule-1',
    seatId: `seat-${id}`,
    status,
    holdExpiresAt: null,
    createdAt: new Date('2026-12-29T00:00:00.000Z'),
    updatedAt: new Date('2026-12-29T00:00:00.000Z'),
    seat: {
      id: `seat-${id}`,
      busId: 'bus-1',
      seatNumber: id,
      seatLetter: 'A',
      row: 1,
      column: 1,
      side: 'LEFT',
      category: 'STANDARD',
      x: 0,
      z: 0,
      isActive: true,
      positionIndex: 1,
    },
    holds: activeHold
      ? [{ userId: 'held-user', guestSessionId: null, expiresAt: new Date(Date.now() + 10 * 60_000) }]
      : [],
    bookingPassengers: gender === undefined ? [] : [{ gender }],
  };
}

function createService(rows: ReturnType<typeof buildSeatRow>[]) {
  const scheduleSeatFindMany = jest.fn().mockResolvedValue(rows);
  const prisma = {
    schedule: {
      findUnique: jest.fn().mockResolvedValue({ id: 'schedule-1', busId: 'bus-1' }),
    },
    seatLayout: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'layout-1',
        busId: 'bus-1',
        template: 'STANDARD_2_2',
        totalSeats: 40,
        rows: 10,
        leftSeats: 2,
        aisleSeats: 0,
        rightSeats: 2,
        lengthM: 10,
        widthM: 3,
        aisleWidthM: 0.5,
        rowPitchM: 0.8,
        version: 1,
        generatedAt: new Date('2026-12-29T00:00:00.000Z'),
      }),
    },
    scheduleSeat: { findMany: scheduleSeatFindMany },
  } as unknown as PrismaService;
  const pricing = { priceSeats: jest.fn().mockResolvedValue([]) } as unknown as PricingService;
  const settings = {
    getSettings: jest.fn().mockResolvedValue({ holdMinutes: 10, maxSeatsPerBooking: 6 }),
  } as unknown as SettingsService;
  const seatLayout = {} as SeatLayoutService;

  const service = new SeatInventoryService(prisma, pricing, settings, seatLayout);
  return { service, scheduleSeatFindMany };
}

describe('SeatInventoryService passenger gender privacy', () => {
  it('exposes only confirmed paid passenger gender on booked seats with no passenger PII', async () => {
    const { service, scheduleSeatFindMany } = createService([
      buildSeatRow({ id: '1A', status: 'BOOKED', gender: 'MALE' }),
      buildSeatRow({ id: '2A', status: 'BOOKED', gender: 'FEMALE' }),
      buildSeatRow({ id: '3A', status: 'BOOKED', gender: null }),
      buildSeatRow({ id: '4A', status: 'BOOKED', gender: 'OTHER' }),
    ]);

    const map = await service.getSeatMap('schedule-1');

    expect(map.seats.map((seat) => seat.passengerGender)).toEqual(['MALE', 'FEMALE', null, null]);
    expect(map.seats.filter((seat) => seat.status === 'BOOKED')).toHaveLength(4);

    const bookedSeatKeys = Object.keys(map.seats[0]).sort();
    expect(bookedSeatKeys).toEqual(
      [
        'category',
        'column',
        'heldByMe',
        'heldUntil',
        'isActive',
        'passengerGender',
        'price',
        'row',
        'scheduleSeatId',
        'seatId',
        'seatLetter',
        'seatNumber',
        'side',
        'status',
        'x',
        'z',
      ].sort(),
    );
    for (const key of ['fullName', 'email', 'phone', 'nicPassport', 'bookingId', 'reference', 'userId', 'guestSessionId']) {
      expect(bookedSeatKeys).not.toContain(key);
    }

    const include = scheduleSeatFindMany.mock.calls[0][0].include;
    expect(include.bookingPassengers).toEqual({
      where: {
        activeSeatKey: { not: null },
        booking: { is: { status: 'CONFIRMED', payment: { is: { status: 'SUCCESS' } } } },
      },
      select: { gender: true },
      take: 1,
    });
  });

  it.each([
    ['available / released (failed, cancelled, expired)', 'AVAILABLE' as const, false, 'AVAILABLE'],
    ['held (pending payment or active hold)', 'HELD' as const, true, 'HELD'],
    ['blocked', 'BLOCKED' as const, false, 'BLOCKED'],
  ])('never exposes stale passenger gender for %s seats', async (_label, status, activeHold, expectedStatus) => {
    const { service } = createService([buildSeatRow({ id: '5A', status, gender: 'FEMALE', activeHold })]);

    const map = await service.getSeatMap('schedule-1');

    expect(map.seats[0].status).toBe(expectedStatus);
    expect(map.seats[0].passengerGender).toBeNull();
  });

  it('maps historical confirmed bookings without a recorded gender to null fallback', async () => {
    const { service } = createService([buildSeatRow({ id: '6A', status: 'BOOKED', gender: null })]);

    const map = await service.getSeatMap('schedule-1');

    expect(map.seats[0].status).toBe('BOOKED');
    expect(map.seats[0].passengerGender).toBeNull();
  });
});
