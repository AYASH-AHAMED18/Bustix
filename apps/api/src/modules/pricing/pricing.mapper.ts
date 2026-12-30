import type {
  BusType,
  Fare,
  PromoCode,
  Route,
  Schedule,
  ScheduleFareOverride,
  SeatCategory,
} from '@prisma/client';
import type {
  FareDto,
  PromoCodeDto,
  ScheduleFareOverrideDto,
} from '@bustix/shared-types';
import { toNumber } from '../../common/money.util';

export function toFareDto(
  fare: Fare & { route?: Pick<Route, 'id' | 'name' | 'origin' | 'destination' | 'status'> | null },
): FareDto {
  return {
    id: fare.id,
    routeId: fare.routeId,
    busType: fare.busType as BusType,
    seatCategory: fare.seatCategory,
    basePrice: toNumber(fare.basePrice),
    discountPercent: toNumber(fare.discountPercent),
    discountLabel: fare.discountLabel,
    holidaySurchargePercent: toNumber(fare.holidaySurchargePercent),
    holidayLabel: fare.holidayLabel,
    active: fare.active,
    ...(fare.route
      ? {
          route: {
            id: fare.route.id,
            name: fare.route.name,
            origin: fare.route.origin,
            destination: fare.route.destination,
            status: fare.route.status,
          },
        }
      : {}),
    updatedAt: fare.updatedAt.toISOString(),
  };
}

export function toOverrideDto(o: ScheduleFareOverride): ScheduleFareOverrideDto {
  return {
    id: o.id,
    scheduleId: o.scheduleId,
    seatCategory: o.seatCategory as SeatCategory,
    price: o.price !== null ? toNumber(o.price) : null,
    discountPercent: toNumber(o.discountPercent),
    discountLabel: o.discountLabel,
    holidaySurchargePercent: toNumber(o.holidaySurchargePercent),
    holidayLabel: o.holidayLabel,
    note: o.note,
  };
}

export function toPromoDto(p: PromoCode): PromoCodeDto {
  return {
    id: p.id,
    code: p.code,
    description: p.description,
    discountPercent: toNumber(p.discountPercent),
    maxDiscountAmount: p.maxDiscountAmount !== null ? toNumber(p.maxDiscountAmount) : null,
    minSpend: p.minSpend !== null ? toNumber(p.minSpend) : null,
    active: p.active,
    validFrom: p.validFrom ? p.validFrom.toISOString() : null,
    validTo: p.validTo ? p.validTo.toISOString() : null,
    usageLimit: p.usageLimit,
    usedCount: p.usedCount,
    createdAt: p.createdAt.toISOString(),
  };
}

export type ScheduleWithRelations = Schedule & {
  bus: { id: string; busType: BusType; name: string; registrationNumber: string };
  route?: Route | null;
};
