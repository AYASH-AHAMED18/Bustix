import { Injectable } from '@nestjs/common';
import type { Prisma, RouteStatus } from '@prisma/client';
import type { RouteCreateInput, RouteUpdateInput } from '@bustix/validation';
import { PrismaService } from '../../database/prisma.service';
import { SchedulesService } from '../schedules/schedules.service';
import { AuditService } from '../audit/audit.service';
import { AppError, type Paginated } from '../../common/http';
import { buildPaginationMeta, pageArgs } from '../../common/pagination.util';
import type { RequestMeta } from '../../common/request-meta';
import { routeInclude, toRouteDto } from './routes.mapper';

export interface RouteListQuery {
  page: number;
  pageSize: number;
  search?: string;
  status?: RouteStatus;
}

interface StopInput {
  name: string;
}

@Injectable()
export class RoutesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schedules: SchedulesService,
    private readonly audit: AuditService,
  ) {}

  private buildStops(origin: string, destination: string, intermediate: StopInput[], estimatedMinutes: number) {
    const key = (s: string) => s.trim().toLowerCase();
    const seen = new Set<string>([key(origin), key(destination)]);
    const names: string[] = [origin];
    for (const stop of intermediate) {
      const name = stop.name.trim();
      if (!name) continue;
      const k = key(name);
      if (seen.has(k)) {
        throw new AppError(
          'DUPLICATE_STOP',
          k === key(origin) || k === key(destination)
            ? `Intermediate stop "${name}" cannot be the same as the origin or destination`
            : `Stop "${name}" appears more than once`,
          400,
        );
      }
      seen.add(k);
      names.push(name);
    }
    names.push(destination);
    const segments = names.length - 1;
    return names.map((name, index) => ({
      name,
      sequence: index,
      offsetMinutes: index === 0 ? 0 : Math.round((estimatedMinutes * index) / segments),
    }));
  }

  private async assertNoDuplicate(origin: string, destination: string, excludeId?: string) {
    const duplicate = await this.prisma.route.findFirst({
      where: {
        origin: { equals: origin, mode: 'insensitive' },
        destination: { equals: destination, mode: 'insensitive' },
        status: { not: 'ARCHIVED' },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
    });
    if (duplicate) {
      throw AppError.conflict('DUPLICATE_ROUTE', `A route from ${origin} to ${destination} already exists (${duplicate.name})`, {
        existingRouteId: duplicate.id,
      });
    }
  }

  private async scheduleCounts(routeIds: string[]): Promise<Map<string, number>> {
    if (routeIds.length === 0) return new Map();
    const groups = await this.prisma.schedule.groupBy({
      by: ['routeId'],
      where: { routeId: { in: routeIds }, status: 'SCHEDULED', departAt: { gte: new Date() } },
      _count: { _all: true },
    });
    return new Map(groups.map((g) => [g.routeId, g._count._all]));
  }

  async listAdmin(query: RouteListQuery): Promise<Paginated<ReturnType<typeof toRouteDto>>> {
    const where: Prisma.RouteWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { origin: { contains: query.search, mode: 'insensitive' } },
              { destination: { contains: query.search, mode: 'insensitive' } },
              { stops: { some: { name: { contains: query.search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.route.findMany({
        where,
        include: routeInclude,
        orderBy: [{ origin: 'asc' }, { destination: 'asc' }],
        ...pageArgs(query.page, query.pageSize),
      }),
      this.prisma.route.count({ where }),
    ]);
    const counts = await this.scheduleCounts(rows.map((r) => r.id));
    return {
      items: rows.map((r) => toRouteDto(r, counts.get(r.id) ?? 0)),
      meta: buildPaginationMeta(query.page, query.pageSize, total),
    };
  }

  async listPublic() {
    const rows = await this.prisma.route.findMany({
      where: { status: 'ACTIVE' },
      include: routeInclude,
      orderBy: [{ origin: 'asc' }, { destination: 'asc' }],
    });
    const counts = await this.scheduleCounts(rows.map((r) => r.id));
    return rows.map((r) => toRouteDto(r, counts.get(r.id) ?? 0));
  }

  async findOne(id: string) {
    const route = await this.prisma.route.findUnique({ where: { id }, include: routeInclude });
    if (!route) throw AppError.notFound('Route');
    const counts = await this.scheduleCounts([id]);
    return toRouteDto(route, counts.get(id) ?? 0);
  }

  async create(input: RouteCreateInput, actorId: string, meta: RequestMeta) {
    const origin = input.origin.trim();
    const destination = input.destination.trim();
    if (origin.toLowerCase() === destination.toLowerCase()) {
      throw new AppError('INVALID_ROUTE', 'Origin and destination must be different', 400);
    }
    await this.assertNoDuplicate(origin, destination);
    const stops = this.buildStops(origin, destination, input.stops ?? [], input.estimatedMinutes);
    const route = await this.prisma.route.create({
      data: {
        name: input.name?.trim() ? input.name.trim() : `${origin} → ${destination}`,
        origin,
        destination,
        distanceKm: input.distanceKm ?? null,
        estimatedMinutes: input.estimatedMinutes,
        description: input.description?.trim() ? input.description.trim() : null,
        status: (input.status ?? 'ACTIVE') as RouteStatus,
        stops: { create: stops },
      },
      include: routeInclude,
    });
    await this.audit.record({
      userId: actorId,
      action: 'route.create',
      entity: 'Route',
      entityId: route.id,
      metadata: { name: route.name, origin, destination, estimatedMinutes: route.estimatedMinutes },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return this.findOne(route.id);
  }

  async update(id: string, input: RouteUpdateInput, actorId: string, meta: RequestMeta) {
    const existing = await this.prisma.route.findUnique({ where: { id }, include: routeInclude });
    if (!existing) throw AppError.notFound('Route');
    if (existing.status === 'ARCHIVED') {
      throw new AppError('ROUTE_ARCHIVED', 'Archived routes cannot be edited. Restore the route first.', 400);
    }
    const origin = input.origin?.trim() ?? existing.origin;
    const destination = input.destination?.trim() ?? existing.destination;
    if (origin.toLowerCase() === destination.toLowerCase()) {
      throw new AppError('INVALID_ROUTE', 'Origin and destination must be different', 400);
    }
    const endpointsChanged = origin.toLowerCase() !== existing.origin.toLowerCase() || destination.toLowerCase() !== existing.destination.toLowerCase();
    if (endpointsChanged) await this.assertNoDuplicate(origin, destination, id);

    const estimatedMinutes = input.estimatedMinutes ?? existing.estimatedMinutes;
    const stopsChanged = input.stops !== undefined || endpointsChanged || estimatedMinutes !== existing.estimatedMinutes;
    let stopRows: { name: string; sequence: number; offsetMinutes: number }[] | null = null;
    if (stopsChanged) {
      const intermediate: StopInput[] = input.stops ?? existing.stops
        .slice()
        .sort((a, b) => a.sequence - b.sequence)
        .slice(1, -1)
        .map((s) => ({ name: s.name }));
      stopRows = this.buildStops(origin, destination, intermediate, estimatedMinutes);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.route.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name.trim() ? input.name.trim() : `${origin} → ${destination}` } : {}),
          origin,
          destination,
          ...(input.distanceKm !== undefined ? { distanceKm: input.distanceKm } : {}),
          estimatedMinutes,
          ...(input.description !== undefined ? { description: input.description.trim() ? input.description.trim() : null } : {}),
          ...(input.status !== undefined ? { status: input.status as RouteStatus } : {}),
        },
      });
      if (stopRows) {
        await tx.routeStop.deleteMany({ where: { routeId: id } });
        await tx.routeStop.createMany({ data: stopRows.map((s) => ({ ...s, routeId: id })) });
      }
      await this.audit.record(
        {
          userId: actorId,
          action: 'route.update',
          entity: 'Route',
          entityId: id,
          metadata: { changes: input },
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
        tx,
      );
    });
    return this.findOne(id);
  }

  async setStatus(id: string, status: RouteStatus, actorId: string, meta: RequestMeta, cancelUpcoming = false) {
    const route = await this.prisma.route.findUnique({ where: { id } });
    if (!route) throw AppError.notFound('Route');
    if (route.status === status) return this.findOne(id);
    let cancelResult: { cancelledSchedules: number; refundedAmount: number } | undefined;
    if (status === 'INACTIVE' || status === 'ARCHIVED') {
      const upcoming = await this.prisma.schedule.count({ where: { routeId: id, status: 'SCHEDULED', departAt: { gte: new Date() } } });
      if (upcoming > 0) {
        if (!cancelUpcoming) {
          throw AppError.conflict(
            'ROUTE_HAS_UPCOMING_SCHEDULES',
            `${route.name} has ${upcoming} upcoming scheduled departure(s). Confirm cancelling them before deactivating this route.`,
            { upcomingSchedules: upcoming },
          );
        }
        cancelResult = await this.schedules.cancelUpcomingForRoute(
          id,
          actorId,
          meta,
          status === 'ARCHIVED' ? 'Route archived by operator' : 'Route deactivated by operator',
        );
      }
    }
    await this.prisma.route.update({ where: { id }, data: { status } });
    await this.audit.record({
      userId: actorId,
      action: 'route.status.update',
      entity: 'Route',
      entityId: id,
      metadata: { from: route.status, to: status, ...(cancelResult ?? {}) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return { ...(await this.findOne(id)), ...(cancelResult ?? {}) };
  }

  async archive(id: string, actorId: string, meta: RequestMeta, cancelUpcoming = false) {
    return this.setStatus(id, 'ARCHIVED', actorId, meta, cancelUpcoming);
  }
}
