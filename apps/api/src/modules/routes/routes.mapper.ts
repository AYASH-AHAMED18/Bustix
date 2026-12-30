import type { Prisma } from '@prisma/client';
import type { RouteDto } from '@bustix/shared-types';

export function toRouteDto(
  route: {
    id: string;
    name: string;
    origin: string;
    destination: string;
    distanceKm: Prisma.Decimal | number | null;
    estimatedMinutes: number;
    description: string | null;
    status: string;
    createdAt: Date;
    updatedAt: Date;
    stops?: { id: string; name: string; sequence: number; offsetMinutes: number | null }[];
  },
  activeSchedules?: number,
): RouteDto {
  const dto: RouteDto = {
    id: route.id,
    name: route.name,
    origin: route.origin,
    destination: route.destination,
    distanceKm: route.distanceKm !== null ? Number(route.distanceKm) : null,
    estimatedMinutes: route.estimatedMinutes,
    description: route.description,
    status: route.status as RouteDto['status'],
    stops: (route.stops ?? [])
      .slice()
      .sort((a, b) => a.sequence - b.sequence)
      .map((s) => ({ id: s.id, name: s.name, sequence: s.sequence, offsetMinutes: s.offsetMinutes })),
    createdAt: route.createdAt.toISOString(),
    updatedAt: route.updatedAt.toISOString(),
  };
  if (activeSchedules !== undefined) dto.activeSchedules = activeSchedules;
  return dto;
}

export const routeInclude = {
  stops: { orderBy: { sequence: 'asc' as const } },
} satisfies Prisma.RouteInclude;
