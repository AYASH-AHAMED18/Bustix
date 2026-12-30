import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { SeatHoldDto } from '@bustix/shared-types';
import type { HoldSeatsInput, ReleaseSeatsInput } from '@bustix/validation';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../database/redis.service';
import { SettingsService } from '../settings/settings.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { AppError } from '../../common/http';
import { holderWhere, holdBelongsToHolder, type SeatHolder } from '../../common/guest.util';

export interface HoldResult {
  scheduleId: string;
  expiresAt: string;
  holdMinutes: number;
  holds: SeatHoldDto[];
}

interface LockedSeatRow {
  id: string;
  status: string;
  holdExpiresAt: Date | null;
  seatId: string;
  seatNumber: string;
  seatActive: boolean;
}

const MAX_TX_RETRIES = 3;

export function seatLockRedisKey(scheduleId: string, seatId: string): string {
  return `seat-hold:${scheduleId}:${seatId}`;
}

@Injectable()
export class SeatLocksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly settings: SettingsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  private async lockRows(tx: Prisma.TransactionClient, scheduleId: string, seatIds: string[]): Promise<LockedSeatRow[]> {
    await tx.$queryRaw`SELECT "id" FROM "ScheduleSeat" WHERE "scheduleId" = ${scheduleId} AND "seatId" = ANY(${seatIds}::text[]) ORDER BY "id" FOR UPDATE`;
    return tx.$queryRaw<LockedSeatRow[]>`
      SELECT ss."id", ss."status"::text AS "status", ss."holdExpiresAt", ss."seatId", s."seatNumber", s."isActive" AS "seatActive"
      FROM "ScheduleSeat" ss JOIN "Seat" s ON s."id" = ss."seatId"
      WHERE ss."scheduleId" = ${scheduleId} AND ss."seatId" = ANY(${seatIds}::text[])
      ORDER BY s."seatNumber" ASC
    `;
  }

  private async expireStaleHoldsForSeats(tx: Prisma.TransactionClient, scheduleSeatIds: string[], now: Date): Promise<void> {
    if (scheduleSeatIds.length === 0) return;
    await tx.seatHold.updateMany({
      where: { scheduleSeatId: { in: scheduleSeatIds }, status: 'ACTIVE', expiresAt: { lte: now } },
      data: { status: 'EXPIRED' },
    });
    await tx.scheduleSeat.updateMany({
      where: { id: { in: scheduleSeatIds }, status: 'HELD', holdExpiresAt: { lte: now } },
      data: { status: 'AVAILABLE', holdExpiresAt: null },
    });
    await tx.scheduleSeat.updateMany({
      where: { id: { in: scheduleSeatIds }, status: 'HELD', holdExpiresAt: null },
      data: { status: 'AVAILABLE' },
    });
  }

  async holdSeats(holder: SeatHolder, input: HoldSeatsInput): Promise<HoldResult> {
    const settings = await this.settings.getSettings();
    const maxSeats = settings.maxSeatsPerBooking;
    const seatIds = Array.from(new Set(input.seatIds));
    if (seatIds.length === 0) throw new AppError('NO_SEATS', 'Select at least one seat', 400);
    if (seatIds.length > maxSeats) {
      throw new AppError('TOO_MANY_SEATS', `You can hold up to ${maxSeats} seats at a time`, 400);
    }

    let lastError: unknown;
    for (let attempt = 0; attempt < MAX_TX_RETRIES; attempt += 1) {
      try {
        const result = await this.prisma.$transaction(
          async (tx) => {
            const now = new Date();
            const schedule = await tx.schedule.findUnique({ where: { id: input.scheduleId }, include: { bus: true, route: true } });
            if (!schedule) throw AppError.notFound('Schedule');
            if (schedule.status !== 'SCHEDULED') {
              throw new AppError('SCHEDULE_UNAVAILABLE', 'This departure is no longer open for booking', 400);
            }
            if (schedule.departAt.getTime() <= now.getTime()) {
              throw new AppError('SCHEDULE_DEPARTED', 'This bus has already departed', 400);
            }

            const rows = await this.lockRows(tx, schedule.id, seatIds);
            if (rows.length !== seatIds.length) {
              throw new AppError('SEAT_NOT_FOUND', 'One or more selected seats are not part of this schedule', 400);
            }
            const inactive = rows.filter((r) => !r.seatActive);
            if (inactive.length > 0) {
              throw AppError.conflict('SEAT_UNAVAILABLE', `Seat(s) ${inactive.map((r) => r.seatNumber).join(', ')} are not available on this bus`, {
                seatNumbers: inactive.map((r) => r.seatNumber),
              });
            }

            await this.expireStaleHoldsForSeats(tx, rows.map((r) => r.id), now);

            const freshRows = await tx.scheduleSeat.findMany({
              where: { id: { in: rows.map((r) => r.id) } },
              include: { seat: { select: { seatNumber: true } }, holds: { where: { status: 'ACTIVE', expiresAt: { gt: now } } } },
            });

            const unavailable: string[] = [];
            const takenByOther: string[] = [];
            for (const row of freshRows) {
              if (row.status === 'BOOKED' || row.status === 'BLOCKED') unavailable.push(row.seat.seatNumber);
              else if (row.status === 'HELD') {
                const hold = row.holds[0];
                if (!hold || !holdBelongsToHolder(hold, holder)) takenByOther.push(row.seat.seatNumber);
              }
            }
            if (unavailable.length > 0) {
              throw AppError.conflict('SEAT_UNAVAILABLE', `Seat(s) ${unavailable.join(', ')} are already booked`, { seatNumbers: unavailable });
            }
            if (takenByOther.length > 0) {
              throw AppError.conflict('SEAT_HELD', `Seat(s) ${takenByOther.join(', ')} are temporarily reserved by another passenger`, {
                seatNumbers: takenByOther,
              });
            }

            // Enforce per-customer limit across the schedule.
            const existingOwnHolds = await tx.seatHold.count({
              where: {
                ...holderWhere(holder),
                status: 'ACTIVE',
                expiresAt: { gt: now },
                scheduleSeat: { scheduleId: schedule.id, seatId: { notIn: seatIds } },
              },
            });
            if (existingOwnHolds + seatIds.length > maxSeats) {
              throw new AppError('TOO_MANY_SEATS', `You can hold up to ${maxSeats} seats on this departure. Release a seat first.`, 400);
            }

            const expiresAt = new Date(now.getTime() + settings.holdMinutes * 60_000);
            const holds: SeatHoldDto[] = [];
            for (const row of freshRows) {
              const ownHold = row.holds.find((h) => holdBelongsToHolder(h, holder));
              if (ownHold) {
                const updated = await tx.seatHold.update({
                  where: { id: ownHold.id },
                  data: {
                    expiresAt,
                    ...(holder.userId ? { userId: holder.userId, guestSessionId: null } : {}),
                  },
                });
                holds.push({
                  id: updated.id,
                  scheduleSeatId: row.id,
                  seatId: row.seatId,
                  seatNumber: row.seat.seatNumber,
                  userId: holder.userId,
                  expiresAt: expiresAt.toISOString(),
                });
              } else {
                const created = await tx.seatHold.create({
                  data: {
                    scheduleSeatId: row.id,
                    userId: holder.userId,
                    guestSessionId: holder.userId ? null : holder.guestSessionId,
                    expiresAt,
                    status: 'ACTIVE',
                  },
                });
                holds.push({
                  id: created.id,
                  scheduleSeatId: row.id,
                  seatId: row.seatId,
                  seatNumber: row.seat.seatNumber,
                  userId: holder.userId,
                  expiresAt: expiresAt.toISOString(),
                });
              }
              await tx.scheduleSeat.update({ where: { id: row.id }, data: { status: 'HELD', holdExpiresAt: expiresAt } });
            }
            return {
              scheduleId: schedule.id,
              expiresAt: expiresAt.toISOString(),
              holdMinutes: settings.holdMinutes,
              holds: holds.sort((a, b) => a.seatNumber.localeCompare(b.seatNumber)),
              seatNumbers: freshRows.map((r) => r.seat.seatNumber),
            };
          },
          { isolationLevel: 'Serializable', timeout: 15000 },
        );

        const ttl = Math.max(1, Math.ceil((new Date(result.expiresAt).getTime() - Date.now()) / 1000));
        for (const hold of result.holds) {
          await this.redis.set(seatLockRedisKey(result.scheduleId, hold.seatId), hold.id, ttl);
        }
        this.realtime.emitSeatUpdate(result.scheduleId, {
          action: 'HELD',
          seats: result.holds.map((h) => ({ scheduleSeatId: h.scheduleSeatId, seatId: h.seatId, seatNumber: h.seatNumber, status: 'HELD' as const })),
          expiresAt: result.expiresAt,
          heldByUserId: holder.userId,
        });
        return {
          scheduleId: result.scheduleId,
          expiresAt: result.expiresAt,
          holdMinutes: result.holdMinutes,
          holds: result.holds,
        };
      } catch (error) {
        lastError = error;
        const retryable = error instanceof Error && /P2034|40001|40P01|write conflict|deadlock/i.test(`${(error as { code?: string }).code ?? ''} ${error.message}`);
        if (!retryable || attempt === MAX_TX_RETRIES - 1) throw error;
        await new Promise((resolve) => setTimeout(resolve, 40 * (attempt + 1)));
      }
    }
    throw lastError instanceof Error ? lastError : new AppError('HOLD_FAILED', 'Could not hold seats. Please try again.', 409);
  }

  async releaseSeats(holder: SeatHolder, input: ReleaseSeatsInput): Promise<{ released: number }> {
    const seatIds = Array.from(new Set(input.seatIds));
    if (seatIds.length === 0) return { released: 0 };
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.scheduleSeat.findMany({
        where: { scheduleId: input.scheduleId, seatId: { in: seatIds } },
        include: {
          seat: { select: { seatNumber: true } },
          bookingPassengers: { where: { activeSeatKey: { not: null } }, select: { id: true } },
          holds: { where: { status: 'ACTIVE', ...holderWhere(holder) } },
        },
      });
      const blocked = rows.filter((r) => r.bookingPassengers.length > 0);
      if (blocked.length > 0) {
        throw new AppError(
          'SEAT_IN_BOOKING',
          `Seat(s) ${blocked.map((r) => r.seat.seatNumber).join(', ')} belong to an active booking. Cancel the booking instead.`,
          409,
        );
      }
      const releasable = rows.filter((r) => r.holds.length > 0);
      const seatIdsToRelease = releasable.map((r) => r.id);
      if (seatIdsToRelease.length === 0) return { released: 0, seats: [] as { scheduleSeatId: string; seatId: string; seatNumber: string }[] };

      await tx.seatHold.updateMany({
        where: { scheduleSeatId: { in: seatIdsToRelease }, ...holderWhere(holder), status: 'ACTIVE' },
        data: { status: 'RELEASED', releasedAt: now },
      });
      await tx.scheduleSeat.updateMany({
        where: { id: { in: seatIdsToRelease }, status: 'HELD' },
        data: { status: 'AVAILABLE', holdExpiresAt: null },
      });
      return {
        released: seatIdsToRelease.length,
        seats: releasable.map((r) => ({ scheduleSeatId: r.id, seatId: r.seatId, seatNumber: r.seat.seatNumber })),
      };
    });

    for (const seat of result.seats) {
      await this.redis.del(seatLockRedisKey(input.scheduleId, seat.seatId));
    }
    if (result.seats.length > 0) {
      this.realtime.emitSeatUpdate(input.scheduleId, {
        action: 'RELEASED',
        seats: result.seats.map((s) => ({ ...s, status: 'AVAILABLE' as const })),
        expiresAt: null,
        heldByUserId: holder.userId,
      });
    }
    return { released: result.released };
  }

  async listMine(holder: SeatHolder, scheduleId: string): Promise<SeatHoldDto[]> {
    const now = new Date();
    const holds = await this.prisma.seatHold.findMany({
      where: { ...holderWhere(holder), status: 'ACTIVE', expiresAt: { gt: now }, scheduleSeat: { scheduleId } },
      include: { scheduleSeat: { include: { seat: { select: { seatNumber: true } } } } },
      orderBy: { createdAt: 'desc' },
    });
    return holds.map((h) => ({
      id: h.id,
      scheduleSeatId: h.scheduleSeatId,
      seatId: h.scheduleSeat.seatId ?? '',
      seatNumber: h.scheduleSeat.seat.seatNumber,
      userId: h.userId,
      expiresAt: h.expiresAt.toISOString(),
    }));
  }

  /**
   * Maintenance sweep: expires stale holds and frees their seats. Seats that
   * belong to an active booking are skipped (booking expiry handles them).
   */
  async releaseExpiredHolds(): Promise<{ releasedSeats: number }> {
    const now = new Date();
    const expired = await this.prisma.seatHold.findMany({
      where: { status: 'ACTIVE', expiresAt: { lte: now } },
      select: { id: true, scheduleSeatId: true },
      take: 500,
    });
    if (expired.length === 0) return { releasedSeats: 0 };

    const holdIds = expired.map((h) => h.id);
    const scheduleSeatIds = Array.from(new Set(expired.map((h) => h.scheduleSeatId)));

    const releasedSeats = await this.prisma.$transaction(async (tx) => {
      await tx.seatHold.updateMany({ where: { id: { in: holdIds }, status: 'ACTIVE' }, data: { status: 'EXPIRED' } });

      const candidates = await tx.scheduleSeat.findMany({
        where: {
          id: { in: scheduleSeatIds },
          status: 'HELD',
          OR: [{ holdExpiresAt: { lte: now } }, { holdExpiresAt: null }],
          holds: { none: { status: 'ACTIVE', expiresAt: { gt: now } } },
          bookingPassengers: { none: { activeSeatKey: { not: null } } },
        },
        include: { seat: { select: { seatNumber: true } } },
      });
      const ids = candidates.map((c) => c.id);
      if (ids.length === 0) return [] as { scheduleId: string; scheduleSeatId: string; seatId: string; seatNumber: string }[];
      await tx.scheduleSeat.updateMany({ where: { id: { in: ids } }, data: { status: 'AVAILABLE', holdExpiresAt: null } });
      return candidates.map((c) => ({ scheduleId: c.scheduleId, scheduleSeatId: c.id, seatId: c.seatId, seatNumber: c.seat.seatNumber }));
    });

    const grouped = new Map<string, { scheduleSeatId: string; seatId: string; seatNumber: string }[]>();
    for (const seat of releasedSeats) {
      const list = grouped.get(seat.scheduleId) ?? [];
      list.push({ scheduleSeatId: seat.scheduleSeatId, seatId: seat.seatId, seatNumber: seat.seatNumber });
      grouped.set(seat.scheduleId, list);
      await this.redis.del(seatLockRedisKey(seat.scheduleId, seat.seatId));
    }
    for (const [scheduleId, seats] of grouped.entries()) {
      this.realtime.emitSeatUpdate(scheduleId, {
        action: 'EXPIRED',
        seats: seats.map((s) => ({ ...s, status: 'AVAILABLE' as const })),
        expiresAt: null,
      });
    }
    return { releasedSeats: releasedSeats.length };
  }
}
