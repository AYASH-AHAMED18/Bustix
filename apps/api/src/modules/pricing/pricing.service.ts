import { Injectable } from '@nestjs/common';
import type { BusType, Prisma, PromoCode, SeatCategory } from '@prisma/client';
import type {
  FareCalculationRules,
  FareQuoteDto,
  QuoteItemDto,
  SeatHoldDto,
} from '@bustix/shared-types';
import type {
  FareUpsertInput,
  PromoCodeCreateInput,
  PromoCodeUpdateInput,
  ScheduleFareOverrideInput,
} from '@bustix/validation';
import { PrismaService } from '../../database/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../../common/http';
import { roundMoney, toNumber } from '../../common/money.util';
import {
  toFareDto,
  toOverrideDto,
  toPromoDto,
  type ScheduleWithRelations,
} from './pricing.mapper';

type Db = PrismaService | Prisma.TransactionClient;

export interface PriceableSeat {
  id: string;
  scheduleId?: string;
  seatId?: string;
  seatNumber?: string;
  scheduleSeatId?: string;
  seat?: { id: string; seatNumber: string; category: SeatCategory; isActive?: boolean };
  category?: SeatCategory;
}

export interface PricedSeat {
  scheduleSeatId: string;
  seatId: string;
  seatNumber: string;
  category: SeatCategory;
  basePrice: number;
  discountPercent: number;
  discountAmount: number;
  holidaySurchargePercent: number;
  surchargeAmount: number;
  price: number;
}

export interface PromoValidation {
  valid: boolean;
  message: string;
  promo: PromoCode | null;
  promoDiscount: number;
}

@Injectable()
export class PricingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  // -------------------------------------------------------------------------
  // Fare calculation
  // -------------------------------------------------------------------------

  async resolveRule(
    db: Db,
    scheduleId: string,
    routeId: string,
    busType: BusType,
    seatCategory: SeatCategory,
  ): Promise<FareCalculationRules> {
    const loadOverride = async (category: SeatCategory) =>
      db.scheduleFareOverride.findUnique({ where: { scheduleId_seatCategory: { scheduleId, seatCategory: category } } });
    const loadFare = async (category: SeatCategory) =>
      db.fare.findFirst({ where: { routeId, busType, seatCategory: category, active: true } });

    let override = await loadOverride(seatCategory);
    let fare = await loadFare(seatCategory);
    let effectiveCategory = seatCategory;
    if (!override && seatCategory !== 'STANDARD') {
      override = await loadOverride('STANDARD');
      effectiveCategory = 'STANDARD';
    }
    if (!fare && effectiveCategory !== 'STANDARD') {
      fare = await loadFare('STANDARD');
    } else if (!fare && seatCategory !== 'STANDARD' && !override) {
      fare = await loadFare('STANDARD');
    }

    const basePrice = override?.price !== null && override?.price !== undefined
      ? toNumber(override.price)
      : fare
        ? toNumber(fare.basePrice)
        : null;
    if (basePrice === null) {
      throw new AppError(
        'FARE_NOT_CONFIGURED',
        'No fare is configured for this route and bus type. Please contact support.',
        400,
      );
    }

    return {
      basePrice,
      discountPercent: override ? toNumber(override.discountPercent) : fare ? toNumber(fare.discountPercent) : 0,
      discountLabel: override ? override.discountLabel : fare?.discountLabel ?? null,
      holidaySurchargePercent: override
        ? toNumber(override.holidaySurchargePercent)
        : fare
          ? toNumber(fare.holidaySurchargePercent)
          : 0,
      holidayLabel: override ? override.holidayLabel : fare?.holidayLabel ?? null,
    };
  }

  private priceFromRule(scheduleSeatId: string, seatId: string, seatNumber: string, category: SeatCategory, rule: FareCalculationRules): PricedSeat {
    const basePrice = roundMoney(rule.basePrice);
    const discountAmount = roundMoney((basePrice * rule.discountPercent) / 100);
    const afterDiscount = roundMoney(basePrice - discountAmount);
    const surchargeAmount = roundMoney((afterDiscount * rule.holidaySurchargePercent) / 100);
    const price = roundMoney(afterDiscount + surchargeAmount);
    return {
      scheduleSeatId,
      seatId,
      seatNumber,
      category,
      basePrice,
      discountPercent: rule.discountPercent,
      discountAmount,
      holidaySurchargePercent: rule.holidaySurchargePercent,
      surchargeAmount,
      price,
    };
  }

  /**
   * Prices a set of schedule seats using the route/bus-type fare matrix with
   * optional per-schedule overrides. Used by the seat map and the quote engine.
   */
  async priceSeats(
    schedule: { id: string; routeId: string; bus: { busType: BusType } },
    seats: { id: string; seat: { id: string; seatNumber?: string; category: SeatCategory } }[],
    db: Db = this.prisma,
  ): Promise<PricedSeat[]> {
    const ruleCache = new Map<SeatCategory, FareCalculationRules>();
    const out: PricedSeat[] = [];
    for (const s of seats) {
      let rule = ruleCache.get(s.seat.category);
      if (!rule) {
        rule = await this.resolveRule(db, schedule.id, schedule.routeId, schedule.bus.busType, s.seat.category);
        ruleCache.set(s.seat.category, rule);
      }
      out.push(
        this.priceFromRule(
          s.id,
          s.seat.id,
          s.seat.seatNumber ?? '',
          s.seat.category,
          rule,
        ),
      );
    }
    return out;
  }

  async validatePromo(
    code: string,
    amountBeforePromo: number,
    db: Db = this.prisma,
  ): Promise<PromoValidation> {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) return { valid: false, message: 'Enter a promo code', promo: null, promoDiscount: 0 };
    const promo = await db.promoCode.findUnique({ where: { code: trimmed } });
    if (!promo) return { valid: false, message: 'This promo code does not exist', promo: null, promoDiscount: 0 };
    const now = new Date();
    if (!promo.active) return { valid: false, message: 'This promo code is no longer active', promo: null, promoDiscount: 0 };
    if (promo.validFrom && promo.validFrom.getTime() > now.getTime()) {
      return { valid: false, message: 'This promo code is not active yet', promo: null, promoDiscount: 0 };
    }
    if (promo.validTo && promo.validTo.getTime() < now.getTime()) {
      return { valid: false, message: 'This promo code has expired', promo: null, promoDiscount: 0 };
    }
    if (promo.usageLimit !== null && promo.usedCount >= promo.usageLimit) {
      return { valid: false, message: 'This promo code has reached its usage limit', promo: null, promoDiscount: 0 };
    }
    if (promo.minSpend !== null && amountBeforePromo < toNumber(promo.minSpend)) {
      return {
        valid: false,
        message: `A minimum spend of LKR ${toNumber(promo.minSpend).toLocaleString()} is required for this code`,
        promo: null,
        promoDiscount: 0,
      };
    }
    const rawDiscount = roundMoney((amountBeforePromo * toNumber(promo.discountPercent)) / 100);
    const maxDiscount = promo.maxDiscountAmount !== null ? toNumber(promo.maxDiscountAmount) : null;
    const promoDiscount = maxDiscount !== null ? Math.min(rawDiscount, maxDiscount) : rawDiscount;
    return {
      valid: true,
      message: `${toNumber(promo.discountPercent)}% off applied`,
      promo,
      promoDiscount: roundMoney(promoDiscount),
    };
  }

  /**
   * Full quote for a schedule (all seats or a subset) including promo, fees.
   */
  async quote(
    input: { scheduleId: string; seatIds?: string[]; promoCode?: string | null; includeFee?: boolean },
    db: Db = this.prisma,
  ): Promise<FareQuoteDto & { pricedSeats: PricedSeat[] }> {
    const schedule = await db.schedule.findUnique({
      where: { id: input.scheduleId },
      include: { bus: true, route: true },
    });
    if (!schedule) throw AppError.notFound('Schedule');
    if (schedule.status !== 'SCHEDULED') {
      throw new AppError('SCHEDULE_UNAVAILABLE', 'This schedule is not open for booking', 400);
    }
    let scheduleSeats = await db.scheduleSeat.findMany({
      where: {
        scheduleId: schedule.id,
        ...(input.seatIds ? { seatId: { in: input.seatIds } } : {}),
        seat: { isActive: true },
      },
      include: { seat: true },
    });
    if (input.seatIds) {
      const uniqueIds = new Set(input.seatIds);
      scheduleSeats = scheduleSeats.filter((s) => uniqueIds.has(s.seatId));
      if (scheduleSeats.length !== uniqueIds.size) {
        throw new AppError('SEAT_NOT_FOUND', 'One or more selected seats do not exist on this schedule', 400);
      }
      scheduleSeats.sort((a, b) => a.seat.seatNumber.localeCompare(b.seat.seatNumber));
    } else {
      scheduleSeats.sort((a, b) => a.seat.seatNumber.localeCompare(b.seat.seatNumber));
    }

    const priced = await this.priceSeats(schedule, scheduleSeats, db);
    const subtotal = roundMoney(priced.reduce((sum, p) => sum + p.basePrice, 0));
    const discountAmount = roundMoney(priced.reduce((sum, p) => sum + p.discountAmount, 0));
    const surchargeAmount = roundMoney(priced.reduce((sum, p) => sum + p.surchargeAmount, 0));
    const discountedTotal = roundMoney(priced.reduce((sum, p) => sum + p.price, 0));

    let promoDiscount = 0;
    let promoCode: string | null = null;
    if (input.promoCode) {
      const validation = await this.validatePromo(input.promoCode, discountedTotal, db);
      if (!validation.valid || !validation.promo) {
        throw new AppError('INVALID_PROMO', validation.message, 400);
      }
      promoDiscount = validation.promoDiscount;
      promoCode = validation.promo.code;
    }

    const settings = await this.settings.getSettings();
    const bookingFee = input.includeFee === false ? 0 : roundMoney(settings.bookingFee);
    const total = roundMoney(Math.max(0, discountedTotal - promoDiscount + bookingFee));

    return {
      items: priced.map<QuoteItemDto>((p) => ({
        scheduleSeatId: p.scheduleSeatId,
        seatId: p.seatId,
        seatNumber: p.seatNumber,
        category: p.category,
        basePrice: p.basePrice,
        discountPercent: p.discountPercent,
        discountAmount: p.discountAmount,
        holidaySurchargePercent: p.holidaySurchargePercent,
        surchargeAmount: p.surchargeAmount,
        price: p.price,
      })),
      subtotal,
      discountAmount,
      surchargeAmount,
      promoDiscount,
      promoCode,
      bookingFee,
      total,
      currency: 'LKR',
      pricedSeats: priced,
    };
  }

  /** Lowest bookable price for a schedule (used in search results). */
  async lowestPrice(schedule: { id: string; routeId: string; bus: { busType: BusType } }): Promise<number | null> {
    try {
      const standard = await this.resolveRule(this.prisma, schedule.id, schedule.routeId, schedule.bus.busType, 'STANDARD');
      const basePrice = roundMoney(standard.basePrice);
      const afterDiscount = roundMoney(basePrice - (basePrice * standard.discountPercent) / 100);
      return roundMoney(afterDiscount + (afterDiscount * standard.holidaySurchargePercent) / 100);
    } catch {
      return null;
    }
  }

  async hasFareFor(routeId: string, busType: BusType): Promise<boolean> {
    const fare = await this.prisma.fare.findFirst({ where: { routeId, busType, seatCategory: 'STANDARD', active: true } });
    return Boolean(fare);
  }

  // -------------------------------------------------------------------------
  // Admin – route fares
  // -------------------------------------------------------------------------

  async listFares(filters: { routeId?: string; busType?: BusType } = {}) {
    const fares = await this.prisma.fare.findMany({
      where: { ...(filters.routeId ? { routeId: filters.routeId } : {}), ...(filters.busType ? { busType: filters.busType } : {}) },
      include: { route: { select: { id: true, name: true, origin: true, destination: true, status: true } } },
      orderBy: [{ route: { name: 'asc' } }, { busType: 'asc' }, { seatCategory: 'asc' }],
    });
    return fares.map(toFareDto);
  }

  async upsertFare(input: FareUpsertInput, actorId: string, meta: { ip?: string | null; userAgent?: string | null }) {
    const route = await this.prisma.route.findUnique({ where: { id: input.routeId } });
    if (!route) throw AppError.notFound('Route');
    const data = {
      basePrice: input.basePrice,
      discountPercent: input.discountPercent ?? 0,
      discountLabel: input.discountLabel ? input.discountLabel : null,
      holidaySurchargePercent: input.holidaySurchargePercent ?? 0,
      holidayLabel: input.holidayLabel ? input.holidayLabel : null,
      active: input.active ?? true,
    };
    const fare = await this.prisma.fare.upsert({
      where: {
        routeId_busType_seatCategory: {
          routeId: input.routeId,
          busType: input.busType as BusType,
          seatCategory: input.seatCategory as SeatCategory,
        },
      },
      create: {
        routeId: input.routeId,
        busType: input.busType as BusType,
        seatCategory: input.seatCategory as SeatCategory,
        ...data,
      },
      update: data,
      include: { route: { select: { id: true, name: true, origin: true, destination: true, status: true } } },
    });
    await this.audit.record({
      userId: actorId,
      action: 'fare.upsert',
      entity: 'Fare',
      entityId: fare.id,
      metadata: { ...input },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return toFareDto(fare);
  }

  async deleteFare(id: string, actorId: string, meta: { ip?: string | null; userAgent?: string | null }) {
    const existing = await this.prisma.fare.findUnique({ where: { id } });
    if (!existing) throw AppError.notFound('Fare');
    await this.prisma.fare.delete({ where: { id } });
    await this.audit.record({
      userId: actorId,
      action: 'fare.delete',
      entity: 'Fare',
      entityId: id,
      metadata: { routeId: existing.routeId, busType: existing.busType, seatCategory: existing.seatCategory },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return { deleted: true };
  }

  // -------------------------------------------------------------------------
  // Admin – schedule overrides
  // -------------------------------------------------------------------------

  async listOverrides(scheduleId?: string) {
    const rows = await this.prisma.scheduleFareOverride.findMany({
      where: scheduleId ? { scheduleId } : undefined,
      orderBy: { createdAt: 'desc' },
      take: scheduleId ? undefined : 200,
    });
    return rows.map(toOverrideDto);
  }

  async upsertOverride(
    input: ScheduleFareOverrideInput,
    actorId: string,
    meta: { ip?: string | null; userAgent?: string | null },
  ) {
    const schedule = await this.prisma.schedule.findUnique({ where: { id: input.scheduleId } });
    if (!schedule) throw AppError.notFound('Schedule');
    const data = {
      price: input.price === undefined ? null : input.price,
      discountPercent: input.discountPercent ?? 0,
      discountLabel: input.discountLabel ? input.discountLabel : null,
      holidaySurchargePercent: input.holidaySurchargePercent ?? 0,
      holidayLabel: input.holidayLabel ? input.holidayLabel : null,
      note: input.note ? input.note : null,
    };
    const override = await this.prisma.scheduleFareOverride.upsert({
      where: {
        scheduleId_seatCategory: {
          scheduleId: input.scheduleId,
          seatCategory: input.seatCategory as SeatCategory,
        },
      },
      create: { scheduleId: input.scheduleId, seatCategory: input.seatCategory as SeatCategory, ...data },
      update: data,
    });
    await this.audit.record({
      userId: actorId,
      action: 'scheduleFare.upsert',
      entity: 'ScheduleFareOverride',
      entityId: override.id,
      metadata: { ...input },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return toOverrideDto(override);
  }

  async deleteOverride(id: string, actorId: string, meta: { ip?: string | null; userAgent?: string | null }) {
    const existing = await this.prisma.scheduleFareOverride.findUnique({ where: { id } });
    if (!existing) throw AppError.notFound('Schedule fare override');
    await this.prisma.scheduleFareOverride.delete({ where: { id } });
    await this.audit.record({
      userId: actorId,
      action: 'scheduleFare.delete',
      entity: 'ScheduleFareOverride',
      entityId: id,
      metadata: { scheduleId: existing.scheduleId, seatCategory: existing.seatCategory },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return { deleted: true };
  }

  // -------------------------------------------------------------------------
  // Admin – promo codes
  // -------------------------------------------------------------------------

  async listPromos() {
    const promos = await this.prisma.promoCode.findMany({ orderBy: { createdAt: 'desc' } });
    return promos.map(toPromoDto);
  }

  async createPromo(input: PromoCodeCreateInput, actorId: string, meta: { ip?: string | null; userAgent?: string | null }) {
    const existing = await this.prisma.promoCode.findUnique({ where: { code: input.code } });
    if (existing) throw AppError.conflict('PROMO_EXISTS', `Promo code ${input.code} already exists`);
    const promo = await this.prisma.promoCode.create({
      data: {
        code: input.code,
        description: input.description ? input.description : null,
        discountPercent: input.discountPercent,
        maxDiscountAmount: input.maxDiscountAmount ?? null,
        minSpend: input.minSpend ?? null,
        active: input.active ?? true,
        validFrom: input.validFrom ? new Date(input.validFrom) : null,
        validTo: input.validTo ? new Date(input.validTo) : null,
        usageLimit: input.usageLimit ?? null,
      },
    });
    await this.audit.record({
      userId: actorId,
      action: 'promo.create',
      entity: 'PromoCode',
      entityId: promo.id,
      metadata: { code: promo.code },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return toPromoDto(promo);
  }

  async updatePromo(id: string, input: PromoCodeUpdateInput, actorId: string, meta: { ip?: string | null; userAgent?: string | null }) {
    const existing = await this.prisma.promoCode.findUnique({ where: { id } });
    if (!existing) throw AppError.notFound('Promo code');
    if (input.validFrom && input.validTo && new Date(input.validFrom) >= new Date(input.validTo)) {
      throw new AppError('INVALID_VALIDITY', 'Valid-from must be before valid-to', 400);
    }
    const promo = await this.prisma.promoCode.update({
      where: { id },
      data: {
        ...(input.code !== undefined ? { code: input.code } : {}),
        ...(input.description !== undefined ? { description: input.description ? input.description : null } : {}),
        ...(input.discountPercent !== undefined ? { discountPercent: input.discountPercent } : {}),
        ...(input.maxDiscountAmount !== undefined ? { maxDiscountAmount: input.maxDiscountAmount ?? null } : {}),
        ...(input.minSpend !== undefined ? { minSpend: input.minSpend ?? null } : {}),
        ...(input.active !== undefined ? { active: input.active } : {}),
        ...(input.validFrom !== undefined ? { validFrom: input.validFrom ? new Date(input.validFrom) : null } : {}),
        ...(input.validTo !== undefined ? { validTo: input.validTo ? new Date(input.validTo) : null } : {}),
        ...(input.usageLimit !== undefined ? { usageLimit: input.usageLimit ?? null } : {}),
      },
    });
    await this.audit.record({
      userId: actorId,
      action: 'promo.update',
      entity: 'PromoCode',
      entityId: promo.id,
      metadata: { ...input },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return toPromoDto(promo);
  }

  async deletePromo(id: string, actorId: string, meta: { ip?: string | null; userAgent?: string | null }) {
    const existing = await this.prisma.promoCode.findUnique({ where: { id }, include: { _count: { select: { bookings: true } } } });
    if (!existing) throw AppError.notFound('Promo code');
    if (existing._count.bookings > 0) {
      throw AppError.conflict('PROMO_IN_USE', 'This promo code is referenced by bookings. Deactivate it instead of deleting.');
    }
    await this.prisma.promoCode.delete({ where: { id } });
    await this.audit.record({
      userId: actorId,
      action: 'promo.delete',
      entity: 'PromoCode',
      entityId: id,
      metadata: { code: existing.code },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return { deleted: true };
  }
}

export type { SeatHoldDto };
