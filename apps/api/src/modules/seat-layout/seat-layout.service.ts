import { Injectable } from '@nestjs/common';
import type { Bus, Prisma, Seat, SeatLayout } from '@prisma/client';
import {
  defaultTemplateForBusType,
  diffLayouts,
  generateSeatLayout,
  type GeneratedSeatLayout,
} from '@bustix/seat-layout';
import type { BusType, SeatingTemplate } from '@bustix/shared-config';
import { PrismaService } from '../../database/prisma.service';
import { AppError } from '../../common/http';
import { formatColomboDateTime } from '../../common/time.util';
import type { SeatLayoutMetaDto } from '@bustix/shared-types';

export interface LayoutPreviewInput {
  totalSeats: number;
  busType: BusType;
  seatingTemplate?: SeatingTemplate;
  busId?: string;
}

export interface RemovalBlocker {
  seatNumber: string;
  reason: 'BOOKED' | 'HELD';
  scheduleId: string;
  routeName: string;
  departAt: string;
}

export interface ApplyLayoutResult {
  layout: SeatLayout;
  generated: GeneratedSeatLayout;
  added: string[];
  removed: string[];
  reactivated: string[];
  kept: number;
}

type Db = Prisma.TransactionClient | PrismaService;

@Injectable()
export class SeatLayoutService {
  constructor(private readonly prisma: PrismaService) {}

  toLayoutMeta(layout: SeatLayout): SeatLayoutMetaDto & { heightM: number; frontZoneM: number; rearZoneM: number; seatWidthM: number; seatDepthM: number } {
    return {
      id: layout.id,
      busId: layout.busId,
      template: layout.template as SeatingTemplate,
      totalSeats: layout.totalSeats,
      rows: layout.rows,
      leftSeats: layout.leftSeats,
      aisleSeats: layout.aisleSeats,
      rightSeats: layout.rightSeats,
      lengthM: layout.lengthM,
      widthM: layout.widthM,
      heightM: layout.heightM,
      aisleWidthM: layout.aisleWidthM,
      rowPitchM: layout.rowPitchM,
      frontZoneM: layout.frontZoneM,
      rearZoneM: layout.rearZoneM,
      seatWidthM: layout.seatWidthM,
      seatDepthM: layout.seatDepthM,
      version: layout.version,
      generatedAt: layout.generatedAt.toISOString(),
    };
  }

  async preview(input: LayoutPreviewInput) {
    const template = input.seatingTemplate ?? defaultTemplateForBusType(input.busType);
    const generated = generateSeatLayout({ totalSeats: input.totalSeats, template });
    const base = {
      layout: generated,
      template,
      diff: null as null | {
        addedSeatNumbers: string[];
        removedSeatNumbers: string[];
        keptSeatNumbers: string[];
      },
      blockers: [] as RemovalBlocker[],
      canApply: true,
      current: null as null | { totalSeats: number; template: SeatingTemplate; activeSeats: number },
    };
    if (!input.busId) return base;

    const bus = await this.prisma.bus.findUnique({ where: { id: input.busId }, include: { seats: true } });
    if (!bus) throw AppError.notFound('Bus');
    const existingActive = bus.seats.filter((s) => s.isActive);
    const diff = diffLayouts(existingActive.map((s) => s.seatNumber), generated);
    const removed = existingActive.filter((s) => diff.removedSeatNumbers.includes(s.seatNumber));
    const blockers = await this.findRemovalBlockers(this.prisma, removed, new Date());
    return {
      layout: generated,
      template,
      diff: {
        addedSeatNumbers: diff.added.map((s) => s.seatNumber),
        removedSeatNumbers: diff.removedSeatNumbers,
        keptSeatNumbers: diff.keptSeatNumbers,
      },
      blockers,
      canApply: blockers.length === 0,
      current: {
        totalSeats: bus.totalSeats,
        template: bus.seatingTemplate as SeatingTemplate,
        activeSeats: existingActive.length,
      },
    };
  }

  private async findRemovalBlockers(db: Db, removedSeats: Pick<Seat, 'id' | 'seatNumber'>[], now: Date): Promise<RemovalBlocker[]> {
    const ids = removedSeats.map((s) => s.id);
    if (ids.length === 0) return [];
    const numberById = new Map(removedSeats.map((s) => [s.id, s.seatNumber]));
    const occupied = await db.scheduleSeat.findMany({
      where: {
        seatId: { in: ids },
        OR: [
          { status: 'BOOKED' },
          { status: 'HELD', holdExpiresAt: { gt: now } },
          { bookingPassengers: { some: { activeSeatKey: { not: null } } } },
        ],
      },
      include: {
        schedule: { select: { id: true, departAt: true, route: { select: { name: true } } } },
      },
      orderBy: { schedule: { departAt: 'asc' } },
    });
    const blockers: RemovalBlocker[] = [];
    const seen = new Set<string>();
    for (const row of occupied) {
      const seatNumber = numberById.get(row.seatId) ?? row.seatId;
      if (seen.has(seatNumber)) continue;
      seen.add(seatNumber);
      blockers.push({
        seatNumber,
        reason: row.status === 'BOOKED' || row.status === 'HELD' ? row.status : 'BOOKED',
        scheduleId: row.schedule.id,
        routeName: row.schedule.route.name,
        departAt: formatColomboDateTime(row.schedule.departAt),
      });
    }
    return blockers;
  }

  /**
   * Generates and persists the layout and seat records for a bus inside an
   * existing transaction, keeping schedule inventory and bookings consistent.
   */
  async applyLayout(
    tx: Prisma.TransactionClient,
    bus: Pick<Bus, 'id' | 'busType' | 'seatingTemplate' | 'totalSeats'>,
    target: { totalSeats: number; template: SeatingTemplate },
  ): Promise<ApplyLayoutResult> {
    const now = new Date();
    const generated = generateSeatLayout({ totalSeats: target.totalSeats, template: target.template });
    const existingAll = await tx.seat.findMany({ where: { busId: bus.id } });
    const existingActive = existingAll.filter((s) => s.isActive);
    const existingByNumber = new Map(existingAll.map((s) => [s.seatNumber, s]));
    const diff = diffLayouts(existingActive.map((s) => s.seatNumber), generated);
    const removedNumbers = new Set(diff.removedSeatNumbers);
    const removedSeats = existingActive.filter((s) => removedNumbers.has(s.seatNumber));
    const removedIds = removedSeats.map((s) => s.id);

    if (removedIds.length > 0) {
      // Expire stale holds before deciding whether a seat is still occupied.
      await tx.seatHold.updateMany({
        where: {
          status: 'ACTIVE',
          expiresAt: { lt: now },
          scheduleSeat: { seatId: { in: removedIds } },
        },
        data: { status: 'EXPIRED' },
      });
      await tx.scheduleSeat.updateMany({
        where: { seatId: { in: removedIds }, status: 'HELD', holdExpiresAt: { lt: now } },
        data: { status: 'AVAILABLE', holdExpiresAt: null },
      });
      const blockers = await this.findRemovalBlockers(tx, removedSeats, now);
      if (blockers.length > 0) {
        throw AppError.conflict(
          'CAPACITY_REDUCTION_BLOCKED',
          `Cannot remove ${blockers.length} seat(s) because they are booked or temporarily reserved: ${blockers
            .map((b) => `${b.seatNumber} (${b.reason === 'BOOKED' ? 'booked' : 'on hold'} on ${b.routeName}, ${b.departAt})`)
            .join('; ')}`,
          { blockers },
        );
      }
    }

    const existingLayout = await tx.seatLayout.findUnique({ where: { busId: bus.id } });
    const layoutData = {
      template: generated.template,
      totalSeats: generated.totalSeats,
      rows: generated.rows,
      leftSeats: generated.leftSeats,
      aisleSeats: generated.aisleSeats,
      rightSeats: generated.rightSeats,
      lengthM: generated.lengthM,
      widthM: generated.widthM,
      heightM: generated.heightM,
      aisleWidthM: generated.aisleWidthM,
      rowPitchM: generated.rowPitchM,
      frontZoneM: generated.frontZoneM,
      rearZoneM: generated.rearZoneM,
      seatWidthM: generated.seatWidthM,
      seatDepthM: generated.seatDepthM,
      config: {
        lengthM: generated.lengthM,
        widthM: generated.widthM,
        heightM: generated.heightM,
        aisleWidthM: generated.aisleWidthM,
        rowPitchM: generated.rowPitchM,
        frontZoneM: generated.frontZoneM,
        rearZoneM: generated.rearZoneM,
        seatWidthM: generated.seatWidthM,
        seatDepthM: generated.seatDepthM,
        leftSeats: generated.leftSeats,
        rightSeats: generated.rightSeats,
        seatsPerRow: generated.seatsPerRow,
        rows: generated.rows,
      } as Prisma.InputJsonValue,
    };
    const layout = existingLayout
      ? await tx.seatLayout.update({
          where: { id: existingLayout.id },
          data: { ...layoutData, version: { increment: 1 }, generatedAt: now },
        })
      : await tx.seatLayout.create({ data: { busId: bus.id, ...layoutData } });

    const added: string[] = [];
    const reactivated: string[] = [];
    for (const g of generated.seats) {
      const existing = existingByNumber.get(g.seatNumber);
      const position = {
        layoutId: layout.id,
        seatLetter: g.seatLetter,
        row: g.row,
        column: g.column,
        positionIndex: g.positionIndex,
        side: g.side,
        category: g.category,
        x: g.x,
        z: g.z,
        isActive: true,
      };
      if (existing) {
        await tx.seat.update({ where: { id: existing.id }, data: position });
        if (!existing.isActive) reactivated.push(g.seatNumber);
      } else {
        await tx.seat.create({ data: { busId: bus.id, seatNumber: g.seatNumber, ...position } });
        added.push(g.seatNumber);
      }
    }

    // Deactivate removed seats (never delete – historical bookings reference them).
    if (removedIds.length > 0) {
      await tx.seat.updateMany({ where: { id: { in: removedIds } }, data: { isActive: false } });
      await tx.scheduleSeat.deleteMany({
        where: {
          seatId: { in: removedIds },
          status: 'AVAILABLE',
          schedule: { status: 'SCHEDULED' },
          bookingPassengers: { none: {} },
        },
      });
    }

    // Ensure every active seat has inventory on future scheduled departures.
    const seats = await tx.seat.findMany({ where: { busId: bus.id, isActive: true }, select: { id: true, seatNumber: true } });
    const affectedNumbers = new Set([...added, ...reactivated]);
    const newSeats = seats.filter((s) => affectedNumbers.has(s.seatNumber));
    if (newSeats.length > 0 && (added.length > 0 || reactivated.length > 0)) {
      const upcoming = await tx.schedule.findMany({
        where: { busId: bus.id, status: 'SCHEDULED', departAt: { gt: now } },
        select: { id: true },
      });
      for (const schedule of upcoming) {
        for (const seat of newSeats) {
          await tx.scheduleSeat.upsert({
            where: { scheduleId_seatId: { scheduleId: schedule.id, seatId: seat.id } },
            create: { scheduleId: schedule.id, seatId: seat.id, status: 'AVAILABLE' },
            update: { status: 'AVAILABLE', holdExpiresAt: null },
          });
        }
      }
    }

    return {
      layout,
      generated,
      added,
      removed: diff.removedSeatNumbers,
      reactivated,
      kept: diff.keptSeatNumbers.length,
    };
  }
}
