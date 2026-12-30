import { Injectable } from '@nestjs/common';
import type { BusType, Prisma, ScheduleStatus } from '@prisma/client';
import type { SearchResultDto, ScheduleDto } from '@bustix/shared-types';
import type { ScheduleCreateInput, ScheduleUpdateInput } from '@bustix/validation';
import { PrismaService } from '../../database/prisma.service';
import { PricingService } from '../pricing/pricing.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../audit/audit.service';
import { AppError, type Paginated } from '../../common/http';
import { guestContactEmail, guestContactPhone } from '../../common/guest.util';
import { buildPaginationMeta, pageArgs } from '../../common/pagination.util';
import {
  addDaysToDateString,
  addMinutes,
  colomboDayRange,
  colomboToUtc,
  formatColomboDateTime,
  toColomboDate,
  toColomboTime,
  todayColombo,
} from '../../common/time.util';
import { toScheduleDto, scheduleDetailsInclude, type ScheduleWithDetails } from './schedules.mapper';
import { ScheduleCancellationService } from './schedule-cancellation.service';
import type { RequestMeta } from '../../common/request-meta';

export interface ScheduleListQuery {
  page: number;
  pageSize: number;
  search?: string;
  routeId?: string;
  busId?: string;
  status?: ScheduleStatus;
  from?: string;
  to?: string;
  upcomingOnly?: boolean;
}

@Injectable()
export class SchedulesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly cancellation: ScheduleCancellationService,
  ) {}

  // -------------------------------------------------------------------------
  // Seat availability helpers
  // -------------------------------------------------------------------------

  async seatSummaries(scheduleIds: string[]): Promise<Map<string, { total: number; available: number; booked: number; held: number }>> {
    const map = new Map<string, { total: number; available: number; booked: number; held: number }>();
    if (scheduleIds.length === 0) return map;
    const now = new Date();
    const [groups, expiredHeld] = await Promise.all([
      this.prisma.scheduleSeat.groupBy({
        by: ['scheduleId', 'status'],
        where: { scheduleId: { in: scheduleIds }, seat: { isActive: true } },
        _count: { _all: true },
      }),
      this.prisma.scheduleSeat.groupBy({
        by: ['scheduleId'],
        where: {
          scheduleId: { in: scheduleIds },
          seat: { isActive: true },
          status: 'HELD',
          OR: [{ holdExpiresAt: null }, { holdExpiresAt: { lt: now } }],
        },
        _count: { _all: true },
      }),
    ]);
    const expiredMap = new Map(expiredHeld.map((g) => [g.scheduleId, g._count._all]));
    for (const id of scheduleIds) map.set(id, { total: 0, available: 0, booked: 0, held: 0 });
    for (const g of groups) {
      const entry = map.get(g.scheduleId)!;
      const count = g._count._all;
      if (g.status === 'AVAILABLE') entry.available += count;
      else if (g.status === 'BOOKED') entry.booked += count;
      else if (g.status === 'HELD') {
        entry.held += count;
      }
      entry.total += count;
    }
    for (const [scheduleId, expired] of expiredMap.entries()) {
      const entry = map.get(scheduleId);
      if (entry) {
        entry.available += expired;
        entry.held = Math.max(0, entry.held - expired);
      }
    }
    return map;
  }

  private async enrich(schedules: ScheduleWithDetails[]): Promise<ScheduleDto[]> {
    const summaries = await this.seatSummaries(schedules.map((s) => s.id));
    const out: ScheduleDto[] = [];
    for (const schedule of schedules) {
      const basePrice = await this.pricing.lowestPrice(schedule);
      const summary = summaries.get(schedule.id) ?? { total: 0, available: 0, booked: 0, held: 0 };
      out.push(
        toScheduleDto(schedule, {
          basePrice,
          availableSeats: summary.available,
          totalSeats: summary.total,
          bookedSeats: summary.booked,
        }),
      );
    }
    return out;
  }

  // -------------------------------------------------------------------------
  // Admin queries
  // -------------------------------------------------------------------------

  async listAdmin(query: ScheduleListQuery): Promise<Paginated<ScheduleDto>> {
    const where: Prisma.ScheduleWhereInput = {
      ...(query.routeId ? { routeId: query.routeId } : {}),
      ...(query.busId ? { busId: query.busId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.from || query.to
        ? {
            departAt: {
              ...(query.from ? { gte: colomboDayRange(query.from).start } : {}),
              ...(query.to ? { lt: colomboDayRange(query.to).end } : {}),
            },
          }
        : {}),
      ...(query.upcomingOnly ? { departAt: { gte: new Date() } } : {}),
      ...(query.search
        ? {
            OR: [
              { bus: { name: { contains: query.search, mode: 'insensitive' } } },
              { bus: { registrationNumber: { contains: query.search, mode: 'insensitive' } } },
              { route: { name: { contains: query.search, mode: 'insensitive' } } },
              { route: { origin: { contains: query.search, mode: 'insensitive' } } },
              { route: { destination: { contains: query.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.schedule.findMany({
        where,
        include: scheduleDetailsInclude,
        orderBy: { departAt: 'asc' },
        ...pageArgs(query.page, query.pageSize),
      }),
      this.prisma.schedule.count({ where }),
    ]);
    const items = await this.enrich(rows as ScheduleWithDetails[]);
    return { items, meta: buildPaginationMeta(query.page, query.pageSize, total) };
  }

  async findOne(id: string): Promise<ScheduleDto> {
    const schedule = await this.prisma.schedule.findUnique({ where: { id }, include: scheduleDetailsInclude });
    if (!schedule) throw AppError.notFound('Schedule');
    const [dto] = await this.enrich([schedule as ScheduleWithDetails]);
    return dto;
  }

  // -------------------------------------------------------------------------
  // Public search
  // -------------------------------------------------------------------------

  async search(params: { from: string; to: string; date: string; passengers: number }): Promise<SearchResultDto[]> {
    const { start, end } = colomboDayRange(params.date);
    const schedules = await this.prisma.schedule.findMany({
      where: {
        status: 'SCHEDULED',
        departAt: { gte: start, lt: end },
        route: {
          origin: { equals: params.from, mode: 'insensitive' },
          destination: { equals: params.to, mode: 'insensitive' },
          status: 'ACTIVE',
        },
        bus: { status: 'ACTIVE' },
      },
      include: scheduleDetailsInclude,
      orderBy: { departAt: 'asc' },
    });
    const summaries = await this.seatSummaries(schedules.map((s) => s.id));
    const results: SearchResultDto[] = [];
    for (const schedule of schedules as ScheduleWithDetails[]) {
      const summary = summaries.get(schedule.id) ?? { total: 0, available: 0, booked: 0, held: 0 };
      if (summary.available < params.passengers) continue;
      const lowestPrice = await this.pricing.lowestPrice(schedule);
      if (lowestPrice === null) continue;
      results.push({
        schedule: toScheduleDto(schedule, {
          basePrice: lowestPrice,
          availableSeats: summary.available,
          totalSeats: summary.total,
          bookedSeats: summary.booked,
        }),
        lowestPrice,
        availableSeats: summary.available,
      });
    }
    return results;
  }

  // -------------------------------------------------------------------------
  // Create / update / cancel
  // -------------------------------------------------------------------------

  private async resolveContext(busId: string, routeId: string) {
    const [bus, route] = await Promise.all([
      this.prisma.bus.findUnique({ where: { id: busId } }),
      this.prisma.route.findUnique({ where: { id: routeId } }),
    ]);
    if (!bus) throw new AppError('BUS_NOT_FOUND', 'Selected bus does not exist', 404);
    if (!route) throw new AppError('ROUTE_NOT_FOUND', 'Selected route does not exist', 404);
    if (bus.status !== 'ACTIVE') {
      throw new AppError('BUS_NOT_ACTIVE', `${bus.name} is ${bus.status.toLowerCase()} and cannot be scheduled`, 400);
    }
    if (route.status !== 'ACTIVE') {
      throw new AppError('ROUTE_NOT_ACTIVE', `${route.name} is ${route.status.toLowerCase()} and cannot be scheduled`, 400);
    }
    return { bus, route };
  }

  private async assertNoOverlap(
    db: Prisma.TransactionClient | PrismaService,
    busId: string,
    departAt: Date,
    arriveAt: Date,
    excludeScheduleId?: string,
    ignoreRecurringGroup?: string | null,
  ) {
    const conflict = await db.schedule.findFirst({
      where: {
        busId,
        status: 'SCHEDULED',
        ...(excludeScheduleId ? { id: { not: excludeScheduleId } } : {}),
        departAt: { lt: arriveAt },
        arriveAt: { gt: departAt },
      },
      include: { route: true },
    });
    if (conflict) {
      throw AppError.conflict(
        'SCHEDULE_OVERLAP',
        `This bus is already scheduled on ${conflict.route.origin} → ${conflict.route.destination} (${formatColomboDateTime(conflict.departAt)} – ${formatColomboDateTime(conflict.arriveAt)})`,
        { conflictingScheduleId: conflict.id, departAt: conflict.departAt.toISOString(), arriveAt: conflict.arriveAt.toISOString() },
      );
    }
    void ignoreRecurringGroup;
  }

  async create(input: ScheduleCreateInput, actorId: string, meta: RequestMeta): Promise<ScheduleDto[]> {
    const { bus, route } = await this.resolveContext(input.busId, input.routeId);
    if (!(await this.pricing.hasFareFor(route.id, bus.busType as BusType))) {
      throw new AppError(
        'FARE_REQUIRED',
        `No fare is configured for ${route.name} on ${bus.busType.replace(/_/g, ' ')} buses. Add a route fare first.`,
        400,
      );
    }

    const baseDepart = colomboToUtc(input.departureDate, input.departureTime);
    const explicitArrival = input.arriveDate && input.arriveTime ? colomboToUtc(input.arriveDate, input.arriveTime) : null;
    const durationMinutes = explicitArrival
      ? Math.round((explicitArrival.getTime() - baseDepart.getTime()) / 60_000)
      : route.estimatedMinutes;
    if (durationMinutes <= 0) throw new AppError('INVALID_ARRIVAL', 'Arrival must be after departure', 400);
    if (durationMinutes > 60 * 48) throw new AppError('INVALID_ARRIVAL', 'Journey duration cannot exceed 48 hours', 400);

    const recurrence = input.recurrence;
    const occurrences = recurrence?.count ?? 1;
    const stepDays = recurrence?.frequency === 'WEEKLY' ? 7 : 1;
    const recurringGroupId = recurrence && recurrence.count > 1 ? `rec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}` : null;

    const activeSeats = await this.prisma.seat.findMany({ where: { busId: bus.id, isActive: true }, select: { id: true }, orderBy: { positionIndex: 'asc' } });
    if (activeSeats.length === 0) throw new AppError('BUS_NO_SEATS', 'This bus has no active seats', 400);

    const now = Date.now();
    const createdIds = await this.prisma.$transaction(async (tx) => {
      const ids: string[] = [];
      for (let i = 0; i < occurrences; i += 1) {
        const departAt = new Date(baseDepart.getTime() + i * stepDays * 86_400_000);
        const arriveAt = new Date(departAt.getTime() + durationMinutes * 60_000);
        if (departAt.getTime() <= now - 60_000) {
          throw new AppError('SCHEDULE_IN_PAST', `Departure ${formatColomboDateTime(departAt)} is in the past`, 400);
        }
        await this.assertNoOverlap(tx, bus.id, departAt, arriveAt);
        const schedule = await tx.schedule.create({
          data: {
            busId: bus.id,
            routeId: route.id,
            departAt,
            arriveAt,
            notes: input.notes ? input.notes : null,
            recurringGroupId,
          },
        });
        await tx.scheduleSeat.createMany({
          data: activeSeats.map((s) => ({ scheduleId: schedule.id, seatId: s.id })),
          skipDuplicates: true,
        });
        ids.push(schedule.id);
      }
      await this.audit.record(
        {
          userId: actorId,
          action: 'schedule.create',
          entity: 'Schedule',
          entityId: ids[0],
          metadata: { scheduleIds: ids, busId: bus.id, routeId: route.id, occurrences, recurringGroupId },
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
        tx,
      );
      return ids;
    });

    const rows = await this.prisma.schedule.findMany({ where: { id: { in: createdIds } }, include: scheduleDetailsInclude, orderBy: { departAt: 'asc' } });
    return this.enrich(rows as ScheduleWithDetails[]);
  }

  async update(id: string, input: ScheduleUpdateInput, actorId: string, meta: RequestMeta): Promise<ScheduleDto> {
    const existing = await this.prisma.schedule.findUnique({ where: { id }, include: { bus: true, route: true } });
    if (!existing) throw AppError.notFound('Schedule');
    if (existing.status !== 'SCHEDULED') throw new AppError('SCHEDULE_NOT_EDITABLE', 'Only scheduled departures can be edited', 400);
    if (existing.departAt.getTime() <= Date.now()) throw new AppError('SCHEDULE_STARTED', 'This departure has already left and cannot be edited', 400);

    const targetBusId = input.busId ?? existing.busId;
    const targetRouteId = input.routeId ?? existing.routeId;
    const { bus, route } = await this.resolveContext(targetBusId, targetRouteId);
    const busChanged = targetBusId !== existing.busId;
    const routeChanged = targetRouteId !== existing.routeId;
    if ((busChanged || routeChanged) && !(await this.pricing.hasFareFor(route.id, bus.busType as BusType))) {
      throw new AppError('FARE_REQUIRED', `No fare is configured for ${route.name} on ${bus.busType.replace(/_/g, ' ')} buses. Add a route fare first.`, 400);
    }

    const activeBookings = await this.prisma.booking.findMany({
      where: { scheduleId: id, status: { in: ['PENDING', 'CONFIRMED'] } },
      select: {
        id: true,
        reference: true,
        userId: true,
        contactEmail: true,
        contactPhone: true,
        passengers: { select: { email: true, phone: true } },
      },
    });
    if ((busChanged || routeChanged) && activeBookings.length > 0) {
      throw new AppError(
        'SCHEDULE_HAS_BOOKINGS',
        'This schedule has active bookings. Change the departure time instead, or cancel the schedule to refund passengers.',
        409,
        { activeBookings: activeBookings.length },
      );
    }

    const newDepartAt = input.departureDate || input.departureTime
      ? colomboToUtc(
          input.departureDate ?? toColomboDate(existing.departAt),
          input.departureTime ?? toColomboTime(existing.departAt),
        )
      : existing.departAt;
    let newArriveAt: Date;
    if (input.arriveDate && input.arriveTime) {
      newArriveAt = colomboToUtc(input.arriveDate, input.arriveTime);
    } else if (input.arriveDate === '' || input.arriveTime === '') {
      newArriveAt = addMinutes(newDepartAt, route.estimatedMinutes);
    } else if (input.departureDate || input.departureTime) {
      newArriveAt = new Date(newDepartAt.getTime() + (existing.arriveAt.getTime() - existing.departAt.getTime()));
    } else {
      newArriveAt = existing.arriveAt;
    }
    if (newArriveAt.getTime() <= newDepartAt.getTime()) {
      throw new AppError('INVALID_ARRIVAL', 'Arrival must be after departure', 400);
    }
    if (newDepartAt.getTime() <= Date.now()) {
      throw new AppError('SCHEDULE_IN_PAST', 'Departure must be in the future', 400);
    }

    const timeChanged = newDepartAt.getTime() !== existing.departAt.getTime() || newArriveAt.getTime() !== existing.arriveAt.getTime();
    const timesOrBusChanged = busChanged || timeChanged;

    await this.prisma.$transaction(async (tx) => {
      if (timesOrBusChanged) {
        await this.assertNoOverlap(tx, bus.id, newDepartAt, newArriveAt, id);
      }
      if (busChanged) {
        await tx.seatHold.updateMany({
          where: { status: 'ACTIVE', scheduleSeat: { scheduleId: id } },
          data: { status: 'RELEASED', releasedAt: new Date() },
        });
        await tx.scheduleSeat.deleteMany({ where: { scheduleId: id } });
        const seats = await tx.seat.findMany({ where: { busId: bus.id, isActive: true }, select: { id: true } });
        await tx.scheduleSeat.createMany({
          data: seats.map((s) => ({ scheduleId: id, seatId: s.id })),
          skipDuplicates: true,
        });
      }
      await tx.schedule.update({
        where: { id },
        data: {
          busId: bus.id,
          routeId: route.id,
          departAt: newDepartAt,
          arriveAt: newArriveAt,
          notes: input.notes !== undefined ? (input.notes ? input.notes : null) : existing.notes,
        },
      });
      await this.audit.record(
        {
          userId: actorId,
          action: 'schedule.update',
          entity: 'Schedule',
          entityId: id,
          metadata: { changes: input, busChanged, routeChanged, timeChanged },
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
        tx,
      );
    });

    if (timeChanged && activeBookings.length > 0) {
      const webOrigin = (process.env.WEB_ORIGIN ?? 'http://localhost:3000').replace(/\/$/, '');
      for (const booking of activeBookings) {
        const message = `Your booking ${booking.reference} on ${route.origin} → ${route.destination} now departs on ${formatColomboDateTime(newDepartAt)}. Please review your ticket.`;
        if (booking.userId) {
          await this.notifications.create({
            userId: booking.userId,
            type: 'SCHEDULE_CHANGE',
            title: 'Schedule time changed',
            message,
            data: { bookingId: booking.id, scheduleId: id, departAt: newDepartAt.toISOString() },
          });
        } else {
          await this.notifications.sendGuest({
            email: guestContactEmail(booking),
            phone: guestContactPhone(booking),
            title: 'Schedule time changed',
            message,
            emailCta: {
              label: 'Find my booking',
              url: `${webOrigin}/find-booking?reference=${encodeURIComponent(booking.reference)}`,
            },
          });
        }
      }
    }

    return this.findOne(id);
  }

  async cancel(id: string, actorId: string, meta: RequestMeta, reason?: string) {
    await this.findOne(id);
    return this.cancellation.cancelSchedule(id, { actorId, reason, meta, notify: true });
  }

  // -------------------------------------------------------------------------
  // Background helpers
  // -------------------------------------------------------------------------

  async completePastSchedules(): Promise<number> {
    const result = await this.prisma.schedule.updateMany({
      where: { status: 'SCHEDULED', arriveAt: { lt: new Date() } },
      data: { status: 'COMPLETED' },
    });
    return result.count;
  }

  async upcomingForBus(busId: string, from = new Date()): Promise<number> {
    return this.prisma.schedule.count({ where: { busId, status: 'SCHEDULED', departAt: { gte: from } } });
  }

  async futureDateString(): Promise<string> {
    return todayColombo();
  }

  async cancelUpcomingForRoute(routeId: string, actorId: string, meta: RequestMeta, reason: string) {
    const upcoming = await this.prisma.schedule.findMany({
      where: { routeId, status: 'SCHEDULED', departAt: { gte: new Date() } },
      select: { id: true },
    });
    let cancelled = 0;
    let refunded = 0;
    for (const s of upcoming) {
      const result = await this.cancellation.cancelSchedule(s.id, { actorId, meta, reason, notify: true });
      cancelled += 1;
      refunded += result.refundedAmount;
    }
    return { cancelledSchedules: cancelled, refundedAmount: refunded };
  }

  async cancelUpcomingForBus(busId: string, actorId: string, meta: RequestMeta, reason: string) {
    const upcoming = await this.prisma.schedule.findMany({
      where: { busId, status: 'SCHEDULED', departAt: { gte: new Date() } },
      select: { id: true },
    });
    let cancelled = 0;
    let refunded = 0;
    for (const s of upcoming) {
      const result = await this.cancellation.cancelSchedule(s.id, { actorId, meta, reason, notify: true });
      cancelled += 1;
      refunded += result.refundedAmount;
    }
    return { cancelledSchedules: cancelled, refundedAmount: refunded };
  }
}
