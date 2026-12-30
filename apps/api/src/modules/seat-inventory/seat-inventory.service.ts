import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { ScheduleSeatDto, SeatMapDto } from '@bustix/shared-types';
import { PrismaService } from '../../database/prisma.service';
import { PricingService, type PricedSeat } from '../pricing/pricing.service';
import { SettingsService } from '../settings/settings.service';
import { SeatLayoutService } from '../seat-layout/seat-layout.service';
import { AppError } from '../../common/http';
import { normalizePassengerGender } from '../../common/passenger-gender';
import { toScheduleDto, scheduleDetailsInclude, type ScheduleWithDetails } from '../schedules/schedules.mapper';

@Injectable()
export class SeatInventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
    private readonly settings: SettingsService,
    private readonly seatLayout: SeatLayoutService,
  ) {}

  /**
   * Returns the effective seat map for a schedule. A seat is only considered
   * reserved while an unexpired hold exists; expired holds are presented as
   * available and are lazily cleaned by the maintenance sweep.
   */
  async getSeatMap(scheduleId: string, userId?: string, db: Prisma.TransactionClient | PrismaService = this.prisma, guestSessionId?: string | null): Promise<SeatMapDto> {
    const now = new Date();
    const schedule = await db.schedule.findUnique({
      where: { id: scheduleId },
      include: scheduleDetailsInclude,
    });
    if (!schedule) throw AppError.notFound('Schedule');
    const layout = await db.seatLayout.findUnique({ where: { busId: schedule.busId } });
    if (!layout) throw new AppError('LAYOUT_MISSING', 'This bus has no seat layout configured', 400);

    const scheduleSeats = await db.scheduleSeat.findMany({
      where: { scheduleId, seat: { isActive: true } },
      include: {
        seat: true,
        holds: { where: { status: 'ACTIVE' }, orderBy: { createdAt: 'desc' } },
        bookingPassengers: {
          where: {
            activeSeatKey: { not: null },
            booking: { is: { status: 'CONFIRMED', payment: { is: { status: 'SUCCESS' } } } },
          },
          select: { gender: true },
          take: 1,
        },
      },
      orderBy: { seat: { positionIndex: 'asc' } },
    });

    let priced: PricedSeat[] = [];
    try {
      priced = await this.pricing.priceSeats(schedule, scheduleSeats, db);
    } catch {
      priced = [];
    }
    const priceMap = new Map(priced.map((p) => [p.scheduleSeatId, p.price]));

    const seats: ScheduleSeatDto[] = scheduleSeats.map((ss) => {
      const activeHold = ss.holds.find((h) => h.expiresAt.getTime() > now.getTime());
      let status: ScheduleSeatDto['status'] = ss.status;
      let heldUntil: string | null = null;
      let heldByMe = false;
      if (ss.status === 'HELD') {
        if (!activeHold) {
          status = 'AVAILABLE';
        } else {
          heldUntil = activeHold.expiresAt.toISOString();
          heldByMe = Boolean((userId && activeHold.userId === userId) || (!userId && guestSessionId && activeHold.guestSessionId === guestSessionId));
        }
      }
      if (ss.status === 'AVAILABLE') {
        // Defensive: an active hold may exist if status drifted.
        if (activeHold) {
          status = 'HELD';
          heldUntil = activeHold.expiresAt.toISOString();
          heldByMe = Boolean((userId && activeHold.userId === userId) || (!userId && guestSessionId && activeHold.guestSessionId === guestSessionId));
        }
      }
      return {
        scheduleSeatId: ss.id,
        seatId: ss.seatId,
        seatNumber: ss.seat.seatNumber,
        seatLetter: ss.seat.seatLetter,
        row: ss.seat.row,
        column: ss.seat.column,
        side: ss.seat.side,
        category: ss.seat.category,
        x: ss.seat.x,
        z: ss.seat.z,
        status,
        price: priceMap.get(ss.id) ?? 0,
        heldUntil,
        heldByMe,
        isActive: ss.seat.isActive,
        passengerGender: status === 'BOOKED' ? normalizePassengerGender(ss.bookingPassengers[0]?.gender) : null,
      };
    });

    const settings = await this.settings.getSettings();
    const scheduleDto = toScheduleDto(schedule as ScheduleWithDetails, {
      totalSeats: seats.length,
      availableSeats: seats.filter((s) => s.status === 'AVAILABLE').length,
      bookedSeats: seats.filter((s) => s.status === 'BOOKED').length,
    });

    return {
      schedule: scheduleDto,
      layout: {
        id: layout.id,
        busId: layout.busId,
        template: layout.template as SeatMapDto['layout']['template'],
        totalSeats: layout.totalSeats,
        rows: layout.rows,
        leftSeats: layout.leftSeats,
        aisleSeats: layout.aisleSeats,
        rightSeats: layout.rightSeats,
        lengthM: layout.lengthM,
        widthM: layout.widthM,
        aisleWidthM: layout.aisleWidthM,
        rowPitchM: layout.rowPitchM,
        version: layout.version,
        generatedAt: layout.generatedAt.toISOString(),
      },
      seats,
      currency: 'LKR',
      holdMinutes: settings.holdMinutes,
      maxSeatsPerBooking: settings.maxSeatsPerBooking,
    };
  }
}
