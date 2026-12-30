import type { Prisma } from '@prisma/client';
import type { BusSummaryDto, ScheduleDto } from '@bustix/shared-types';
import { toRouteDto } from '../routes/routes.mapper';
import { diffMinutes } from '../../common/time.util';
import { toBusSummaryDto } from '../buses/buses.mapper';

export const scheduleDetailsInclude = {
  bus: { include: { amenities: true } },
  route: { include: { stops: { orderBy: { sequence: 'asc' as const } } } },
} satisfies Prisma.ScheduleInclude;

export type ScheduleWithDetails = Prisma.ScheduleGetPayload<{ include: typeof scheduleDetailsInclude }>;

export function toScheduleDto(
  schedule: ScheduleWithDetails,
  extras: { basePrice?: number | null; availableSeats?: number; totalSeats?: number; bookedSeats?: number } = {},
): ScheduleDto {
  return {
    id: schedule.id,
    busId: schedule.busId,
    routeId: schedule.routeId,
    departAt: schedule.departAt.toISOString(),
    arriveAt: schedule.arriveAt.toISOString(),
    status: schedule.status,
    notes: schedule.notes,
    recurringGroupId: schedule.recurringGroupId,
    createdAt: schedule.createdAt.toISOString(),
    bus: toBusSummaryDto(schedule.bus) as BusSummaryDto,
    route: toRouteDto(schedule.route),
    ...(extras.basePrice !== undefined && extras.basePrice !== null ? { basePrice: extras.basePrice } : {}),
    ...(extras.availableSeats !== undefined ? { availableSeats: extras.availableSeats } : {}),
    ...(extras.totalSeats !== undefined ? { totalSeats: extras.totalSeats } : {}),
    ...(extras.bookedSeats !== undefined ? { bookedSeats: extras.bookedSeats } : {}),
    durationMinutes: diffMinutes(schedule.departAt, schedule.arriveAt),
  };
}
