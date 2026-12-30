import { Injectable } from '@nestjs/common';
import type { BusStatus, BusType, Prisma, SeatingTemplate } from '@prisma/client';
import type { BusDto } from '@bustix/shared-types';
import { defaultTemplateForBusType } from '@bustix/seat-layout';
import type { BusCreateInput, BusUpdateInput } from '@bustix/validation';
import { PrismaService } from '../../database/prisma.service';
import { SeatLayoutService } from '../seat-layout/seat-layout.service';
import { SchedulesService } from '../schedules/schedules.service';
import { AuditService } from '../audit/audit.service';
import { AppError, type Paginated } from '../../common/http';
import { buildPaginationMeta, pageArgs } from '../../common/pagination.util';
import type { RequestMeta } from '../../common/request-meta';
import {
  busDetailsInclude,
  toBusDto,
  toSeatDto,
  type BusWithDetails,
} from './buses.mapper';

export interface BusListQuery {
  page: number;
  pageSize: number;
  search?: string;
  status?: BusStatus;
  busType?: BusType;
}

@Injectable()
export class BusesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly seatLayout: SeatLayoutService,
    private readonly schedules: SchedulesService,
    private readonly audit: AuditService,
  ) {}

  private async countsFor(busIds: string[]) {
    if (busIds.length === 0) return { seats: new Map<string, number>(), schedules: new Map<string, number>() };
    const now = new Date();
    const [seatGroups, scheduleGroups] = await Promise.all([
      this.prisma.seat.groupBy({
        by: ['busId'],
        where: { busId: { in: busIds }, isActive: true },
        _count: { _all: true },
      }),
      this.prisma.schedule.groupBy({
        by: ['busId'],
        where: { busId: { in: busIds }, status: 'SCHEDULED', departAt: { gte: now } },
        _count: { _all: true },
      }),
    ]);
    return {
      seats: new Map(seatGroups.map((g) => [g.busId, g._count._all])),
      schedules: new Map(scheduleGroups.map((g) => [g.busId, g._count._all])),
    };
  }

  private async resolveAmenityIds(tx: Prisma.TransactionClient, names: string[]): Promise<{ id: string }[]> {
    const clean = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean)));
    const ids: { id: string }[] = [];
    for (const name of clean) {
      const existing = await tx.busAmenity.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } });
      if (existing) ids.push({ id: existing.id });
      else {
        const created = await tx.busAmenity.create({ data: { name } });
        ids.push({ id: created.id });
      }
    }
    return ids;
  }

  private async addMissingScheduleSeats(tx: Prisma.TransactionClient, busId: string, seats: { id: string }[], now: Date) {
    if (seats.length === 0) return;
    const upcoming = await tx.schedule.findMany({ where: { busId, status: 'SCHEDULED', departAt: { gt: now } }, select: { id: true } });
    for (const schedule of upcoming) {
      await tx.scheduleSeat.createMany({
        data: seats.map((s) => ({ scheduleId: schedule.id, seatId: s.id })),
        skipDuplicates: true,
      });
    }
  }

  async listAdmin(query: BusListQuery): Promise<Paginated<BusDto>> {
    const where: Prisma.BusWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.busType ? { busType: query.busType } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { registrationNumber: { contains: query.search, mode: 'insensitive' } },
              { operatorName: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.bus.findMany({
        where,
        include: busDetailsInclude,
        orderBy: { createdAt: 'desc' },
        ...pageArgs(query.page, query.pageSize),
      }),
      this.prisma.bus.count({ where }),
    ]);
    const counts = await this.countsFor(rows.map((r) => r.id));
    return {
      items: rows.map((bus) =>
        toBusDto(bus as BusWithDetails, {
          activeSeats: counts.seats.get(bus.id) ?? 0,
          upcomingSchedules: counts.schedules.get(bus.id) ?? 0,
        }),
      ),
      meta: buildPaginationMeta(query.page, query.pageSize, total),
    };
  }

  async listFeatured(limit = 6): Promise<BusDto[]> {
    const rows = await this.prisma.bus.findMany({
      where: { status: 'ACTIVE' },
      include: busDetailsInclude,
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    const counts = await this.countsFor(rows.map((r) => r.id));
    return rows.map((bus) =>
      toBusDto(bus as BusWithDetails, {
        activeSeats: counts.seats.get(bus.id) ?? 0,
        upcomingSchedules: counts.schedules.get(bus.id) ?? 0,
      }),
    );
  }

  async findOnePublic(id: string): Promise<BusDto> {
    const bus = await this.prisma.bus.findUnique({ where: { id }, include: { ...busDetailsInclude, seats: { where: { isActive: true }, orderBy: { positionIndex: 'asc' } } } });
    if (!bus || bus.status !== 'ACTIVE') throw AppError.notFound('Bus');
    const counts = await this.countsFor([bus.id]);
    return toBusDto(bus as BusWithDetails, {
      activeSeats: counts.seats.get(bus.id) ?? 0,
      upcomingSchedules: counts.schedules.get(bus.id) ?? 0,
      seats: bus.seats.map(toSeatDto),
    });
  }

  async findOneAdmin(id: string): Promise<BusDto> {
    const bus = await this.prisma.bus.findUnique({
      where: { id },
      include: { ...busDetailsInclude, seats: { orderBy: { positionIndex: 'asc' } } },
    });
    if (!bus) throw AppError.notFound('Bus');
    const counts = await this.countsFor([bus.id]);
    return toBusDto(bus as BusWithDetails, {
      activeSeats: counts.seats.get(bus.id) ?? 0,
      upcomingSchedules: counts.schedules.get(bus.id) ?? 0,
      seats: bus.seats.map(toSeatDto),
    });
  }

  async listAmenities() {
    return this.prisma.busAmenity.findMany({ orderBy: { name: 'asc' } });
  }

  async create(input: BusCreateInput, actorId: string, meta: RequestMeta): Promise<BusDto> {
    const registrationNumber = input.registrationNumber.trim().toUpperCase();
    const existing = await this.prisma.bus.findUnique({ where: { registrationNumber } });
    if (existing) throw AppError.conflict('BUS_EXISTS', `A bus with registration ${registrationNumber} already exists`);

    const busType = input.busType as BusType;
    const template = (input.seatingTemplate ?? defaultTemplateForBusType(busType)) as SeatingTemplate;
    const now = new Date();

    const busId = await this.prisma.$transaction(
      async (tx) => {
        const amenities = await this.resolveAmenityIds(tx, input.amenities ?? []);
        const bus = await tx.bus.create({
          data: {
            name: input.name,
            registrationNumber,
            busType,
            operatorName: input.operatorName,
            totalSeats: input.totalSeats,
            seatingTemplate: template,
            status: input.status ?? 'ACTIVE',
            description: input.description ? input.description : null,
            images: input.images ?? [],
            amenities: { connect: amenities },
          },
        });
        const result = await this.seatLayout.applyLayout(tx, bus, { totalSeats: input.totalSeats, template });
        await this.audit.record(
          {
            userId: actorId,
            action: 'bus.create',
            entity: 'Bus',
            entityId: bus.id,
            metadata: {
              registrationNumber,
              totalSeats: input.totalSeats,
              template,
              seatsGenerated: result.generated.seats.length,
              layoutVersion: result.layout.version,
            },
            ip: meta.ip,
            userAgent: meta.userAgent,
          },
          tx,
        );
        return bus.id;
      },
      { timeout: 20000 },
    );
    void now;
    return this.findOneAdmin(busId);
  }

  async update(id: string, input: BusUpdateInput, actorId: string, meta: RequestMeta): Promise<BusDto> {
    const bus = await this.prisma.bus.findUnique({ where: { id } });
    if (!bus) throw AppError.notFound('Bus');
    if (bus.status === 'ARCHIVED') {
      throw new AppError('BUS_ARCHIVED', 'Archived buses cannot be edited. Restore the bus to inactive status first.', 400);
    }
    if (input.registrationNumber) {
      const reg = input.registrationNumber.trim().toUpperCase();
      const clash = await this.prisma.bus.findFirst({ where: { registrationNumber: reg, id: { not: id } } });
      if (clash) throw AppError.conflict('BUS_EXISTS', `A bus with registration ${reg} already exists`);
    }

    const finalBusType = (input.busType ?? bus.busType) as BusType;
    const busTypeChanged = finalBusType !== bus.busType;
    const finalTemplate = (input.seatingTemplate ?? (busTypeChanged ? defaultTemplateForBusType(finalBusType) : bus.seatingTemplate)) as SeatingTemplate;
    const finalSeats = input.totalSeats ?? bus.totalSeats;
    const layoutChanged = finalTemplate !== bus.seatingTemplate || finalSeats !== bus.totalSeats;

    let capacitySummary: { added: string[]; removed: string[]; kept: number } | null = null;

    await this.prisma.$transaction(
      async (tx) => {
        const amenities = input.amenities !== undefined ? await this.resolveAmenityIds(tx, input.amenities) : undefined;
        await tx.bus.update({
          where: { id },
          data: {
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.registrationNumber !== undefined ? { registrationNumber: input.registrationNumber.trim().toUpperCase() } : {}),
            ...(input.busType !== undefined ? { busType: finalBusType } : {}),
            ...(input.operatorName !== undefined ? { operatorName: input.operatorName } : {}),
            ...(input.description !== undefined ? { description: input.description ? input.description : null } : {}),
            ...(input.images !== undefined ? { images: input.images } : {}),
            ...(input.status !== undefined ? { status: input.status } : {}),
            totalSeats: finalSeats,
            seatingTemplate: finalTemplate,
            ...(amenities !== undefined ? { amenities: { set: amenities } } : {}),
          },
        });
        if (layoutChanged) {
          const result = await this.seatLayout.applyLayout(tx, { ...bus, totalSeats: finalSeats, seatingTemplate: finalTemplate }, { totalSeats: finalSeats, template: finalTemplate });
          capacitySummary = { added: result.added, removed: result.removed, kept: result.kept };
        }
        await this.audit.record(
          {
            userId: actorId,
            action: 'bus.update',
            entity: 'Bus',
            entityId: id,
            metadata: {
              changes: input,
              layoutChanged,
              ...(capacitySummary ? { capacity: capacitySummary } : {}),
            },
            ip: meta.ip,
            userAgent: meta.userAgent,
          },
          tx,
        );
      },
      { timeout: 20000 },
    );
    return this.findOneAdmin(id);
  }

  async setStatus(
    id: string,
    status: BusStatus,
    actorId: string,
    meta: RequestMeta,
    cancelUpcomingSchedules = false,
  ): Promise<BusDto & { cancelledSchedules?: number; refundedAmount?: number }> {
    const bus = await this.prisma.bus.findUnique({ where: { id } });
    if (!bus) throw AppError.notFound('Bus');
    if (bus.status === status) return this.findOneAdmin(id);

    let cancelResult: { cancelledSchedules: number; refundedAmount: number } | undefined;
    if (status === 'INACTIVE' || status === 'ARCHIVED') {
      const upcoming = await this.schedules.upcomingForBus(id);
      if (upcoming > 0) {
        if (!cancelUpcomingSchedules) {
          throw AppError.conflict(
            'BUS_HAS_UPCOMING_SCHEDULES',
            `${bus.name} has ${upcoming} upcoming scheduled departure(s). Confirm cancelling them (passengers will be notified and refunded) before deactivating this bus.`,
            { upcomingSchedules: upcoming },
          );
        }
        const cancelled = await this.schedules.cancelUpcomingForBus(
          id,
          actorId,
          meta,
          status === 'ARCHIVED' ? 'Bus archived by operator' : 'Bus deactivated by operator',
        );
        cancelResult = { cancelledSchedules: cancelled.cancelledSchedules, refundedAmount: cancelled.refundedAmount };
      }
    }

    await this.prisma.bus.update({ where: { id }, data: { status } });
    await this.audit.record({
      userId: actorId,
      action: 'bus.status.update',
      entity: 'Bus',
      entityId: id,
      metadata: { from: bus.status, to: status, ...(cancelResult ?? {}) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    const dto = await this.findOneAdmin(id);
    return { ...dto, ...(cancelResult ?? {}) };
  }

  async archive(id: string, actorId: string, meta: RequestMeta, cancelUpcoming = false) {
    return this.setStatus(id, 'ARCHIVED', actorId, meta, cancelUpcoming);
  }
}
