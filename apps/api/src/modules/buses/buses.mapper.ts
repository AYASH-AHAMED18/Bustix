import type { Prisma } from '@prisma/client';
import type { BusAmenityDto, BusDto, BusSummaryDto, SeatDto } from '@bustix/shared-types';

export function toBusSummaryDto(bus: {
  id: string;
  name: string;
  registrationNumber: string;
  busType: string;
  operatorName: string;
  totalSeats: number;
  seatingTemplate: string;
  amenities?: { id: string; name: string; icon: string | null }[];
}): BusSummaryDto {
  const amenities: BusAmenityDto[] = (bus.amenities ?? []).map((a) => ({ id: a.id, name: a.name, icon: a.icon }));
  return {
    id: bus.id,
    name: bus.name,
    registrationNumber: bus.registrationNumber,
    busType: bus.busType as BusSummaryDto['busType'],
    operatorName: bus.operatorName,
    totalSeats: bus.totalSeats,
    seatingTemplate: bus.seatingTemplate as BusSummaryDto['seatingTemplate'],
    amenities,
  };
}

export function toSeatLayoutMeta(layout: {
  id: string;
  busId: string;
  template: string;
  totalSeats: number;
  rows: number;
  leftSeats: number;
  aisleSeats: number;
  rightSeats: number;
  lengthM: number;
  widthM: number;
  aisleWidthM: number;
  rowPitchM: number;
  version: number;
  generatedAt: Date;
}) {
  return {
    id: layout.id,
    busId: layout.busId,
    template: layout.template as 'STANDARD_2_2' | 'LUXURY_2_1',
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
  };
}

export const busDetailsInclude = {
  amenities: { orderBy: { name: 'asc' as const } },
  seatLayout: true,
} satisfies Prisma.BusInclude;

export type BusWithDetails = Prisma.BusGetPayload<{ include: typeof busDetailsInclude }>;

export function toAmenityDto(a: { id: string; name: string; icon: string | null }): BusAmenityDto {
  return { id: a.id, name: a.name, icon: a.icon };
}

export function toSeatDto(s: {
  id: string;
  busId: string;
  seatNumber: string;
  seatLetter: string;
  row: number;
  column: number;
  side: string;
  category: string;
  x: number;
  z: number;
  isActive: boolean;
}): SeatDto {
  return {
    id: s.id,
    busId: s.busId,
    seatNumber: s.seatNumber,
    seatLetter: s.seatLetter,
    row: s.row,
    column: s.column,
    side: s.side as SeatDto['side'],
    category: s.category as SeatDto['category'],
    x: s.x,
    z: s.z,
    isActive: s.isActive,
  };
}

export function toBusDto(
  bus: BusWithDetails,
  extras: { activeSeats?: number; upcomingSchedules?: number; seats?: SeatDto[] } = {},
): BusDto {
  return {
    id: bus.id,
    name: bus.name,
    registrationNumber: bus.registrationNumber,
    busType: bus.busType as BusDto['busType'],
    operatorName: bus.operatorName,
    totalSeats: bus.totalSeats,
    seatingTemplate: bus.seatingTemplate as BusDto['seatingTemplate'],
    status: bus.status,
    description: bus.description,
    images: bus.images,
    amenities: bus.amenities.map(toAmenityDto),
    createdAt: bus.createdAt.toISOString(),
    updatedAt: bus.updatedAt.toISOString(),
    seatLayout: bus.seatLayout ? toSeatLayoutMeta(bus.seatLayout) : null,
    ...(extras.activeSeats !== undefined ? { activeSeats: extras.activeSeats } : {}),
    ...(extras.upcomingSchedules !== undefined ? { upcomingSchedules: extras.upcomingSchedules } : {}),
    ...(extras.seats ? { seats: extras.seats } : {}),
  };
}
