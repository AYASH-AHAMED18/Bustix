import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { BookingDto, PaymentStatus } from '@bustix/shared-types';
import type { BookingCreateInput } from '@bustix/validation';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../database/redis.service';
import { PricingService } from '../pricing/pricing.service';
import { SettingsService } from '../settings/settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { AuditService } from '../audit/audit.service';
import { AppError, type Paginated } from '../../common/http';
import { buildPaginationMeta, pageArgs } from '../../common/pagination.util';
import { randomCode } from '../../common/crypto.util';
import { roundMoney, toNumber } from '../../common/money.util';
import { colomboDayRange, formatColomboDateTime } from '../../common/time.util';
import { refundPaymentInTransaction } from '../../common/refund.util';
import { withSerializableRetry } from '../../common/tx.util';
import type { RequestMeta } from '../../common/request-meta';
import { issueTicketForBooking } from '../tickets/ticket-issue';
import { bookingInclude, toBookingDto, type BookingWithRelations } from './bookings.mapper';
import { seatLockRedisKey } from '../seat-locks/seat-locks.service';
import {
  canAccessBooking,
  guestContactEmail,
  guestContactPhone,
  hashGuestBookingToken,
  holdBelongsToHolder,
  holderWhere,
  newGuestBookingToken,
  type BookingAccessActor,
  type SeatHolder,
} from '../../common/guest.util';

export interface Actor extends BookingAccessActor {
  id?: string;
  role: string;
  email?: string;
}

export interface BookingListQuery {
  page: number;
  pageSize: number;
  search?: string;
  status?: string;
  scheduleId?: string;
  paymentStatus?: PaymentStatus;
  dateFrom?: string;
  dateTo?: string;
}

export interface ConfirmPaidResult {
  justConfirmed: boolean;
  bookingId: string;
  userId: string | null;
  reference: string;
  scheduleId: string;
  totalAmount: number;
  alreadyPaidAt: Date | null;
}

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly pricing: PricingService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
    private readonly audit: AuditService,
  ) {}

  private isStaff(actor: Actor): boolean {
    return actor.role !== 'CUSTOMER';
  }

  private canAccess(booking: { userId: string | null; guestTokenHash: string | null }, actor: Actor): boolean {
    return canAccessBooking(booking, actor);
  }

  private async uniqueReference(tx: Prisma.TransactionClient): Promise<string> {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const candidate = `BTX-${randomCode(10)}`;
      const exists = await tx.booking.findUnique({ where: { reference: candidate }, select: { id: true } });
      if (!exists) return candidate;
    }
    throw new Error('Could not allocate a unique booking reference');
  }

  async create(holder: SeatHolder, input: BookingCreateInput, meta: RequestMeta): Promise<BookingDto> {
    const userId = holder.userId;
    const guestToken = userId ? null : newGuestBookingToken();
    const guestTokenHash = guestToken ? hashGuestBookingToken(guestToken) : null;
    const contactEmail = input.contactEmail ?? '';
    const contactPhone = input.contactPhone ?? '';
    const seatIds = Array.from(new Set(input.seatIds));
    if (seatIds.length !== input.seatIds.length) {
      throw new AppError('DUPLICATE_SEATS', 'Duplicate seats were selected', 400);
    }
    if (input.passengers.length !== seatIds.length) {
      throw new AppError('PASSENGER_COUNT_MISMATCH', 'Please provide passenger details for every selected seat', 400);
    }
    const settings = await this.settings.getSettings();
    if (seatIds.length > settings.maxSeatsPerBooking) {
      throw new AppError('TOO_MANY_SEATS', `You can book up to ${settings.maxSeatsPerBooking} seats at once`, 400);
    }

    const passengersBySeat = new Map<string, (typeof input.passengers)[number]>();
    if (input.passengers.some((p) => p.seatId)) {
      if (!input.passengers.every((p) => p.seatId)) {
        throw new AppError('PASSENGER_SEAT_MISMATCH', 'Assign a seat to every passenger', 400);
      }
      for (const p of input.passengers) {
        const seatId = p.seatId as string;
        if (!seatIds.includes(seatId)) {
          throw new AppError('PASSENGER_SEAT_MISMATCH', 'A passenger is assigned to a seat that was not selected', 400);
        }
        if (passengersBySeat.has(seatId)) {
          throw new AppError('PASSENGER_SEAT_MISMATCH', 'Two passengers are assigned to the same seat', 400);
        }
        passengersBySeat.set(seatId, p);
      }
    }

    const result = await withSerializableRetry(() =>
      this.prisma.$transaction(
        async (tx) => {
          const now = new Date();
          const locked = await tx.$queryRaw<{ id: string }[]>`
            SELECT "id" FROM "ScheduleSeat"
            WHERE "scheduleId" = ${input.scheduleId} AND "seatId" = ANY(${seatIds}::text[])
            ORDER BY "id" FOR UPDATE`;
          if (locked.length !== seatIds.length) {
            throw new AppError('SEAT_NOT_FOUND', 'One or more selected seats are not part of this schedule', 400);
          }

          const schedule = await tx.schedule.findUnique({
            where: { id: input.scheduleId },
            include: { bus: true, route: true },
          });
          if (!schedule) throw AppError.notFound('Schedule');
          if (schedule.status !== 'SCHEDULED') {
            throw new AppError('SCHEDULE_UNAVAILABLE', 'This schedule is no longer open for booking', 400);
          }
          if (schedule.departAt.getTime() <= now.getTime()) {
            throw new AppError('SCHEDULE_DEPARTED', 'This bus has already departed', 400);
          }

          const seatRows = await tx.scheduleSeat.findMany({
            where: { scheduleId: schedule.id, seatId: { in: seatIds } },
            include: { seat: true, holds: { where: { status: 'ACTIVE' } } },
          });
          if (seatRows.length !== seatIds.length) {
            throw new AppError('SEAT_NOT_FOUND', 'One or more selected seats are not part of this schedule', 400);
          }
          const orderedSeats = [...seatRows].sort((a, b) => a.seat.seatNumber.localeCompare(b.seat.seatNumber));
          const inactive = orderedSeats.filter((s) => !s.seat.isActive);
          if (inactive.length > 0) {
            throw AppError.conflict('SEAT_UNAVAILABLE', `Seat(s) ${inactive.map((s) => s.seat.seatNumber).join(', ')} are not available on this bus`);
          }

          // Expire stale holds for the selected rows before evaluating availability.
          const staleActive = await tx.seatHold.findMany({
            where: { scheduleSeatId: { in: orderedSeats.map((s) => s.id) }, status: 'ACTIVE', expiresAt: { lte: now } },
            select: { id: true },
          });
          if (staleActive.length > 0) {
            await tx.seatHold.updateMany({ where: { id: { in: staleActive.map((h) => h.id) } }, data: { status: 'EXPIRED' } });
          }

          const freshSeats = await tx.scheduleSeat.findMany({
            where: { id: { in: orderedSeats.map((s) => s.id) } },
            include: {
              seat: true,
              holds: { where: { status: 'ACTIVE', expiresAt: { gt: now } } },
              bookingPassengers: { where: { activeSeatKey: { not: null } }, select: { id: true } },
            },
          });
          freshSeats.sort((a, b) => a.seat.seatNumber.localeCompare(b.seat.seatNumber));

          const booked: string[] = [];
          const heldByOther: string[] = [];
          for (const seat of freshSeats) {
            if (seat.status === 'BOOKED' || seat.status === 'BLOCKED' || seat.bookingPassengers.length > 0) {
              booked.push(seat.seat.seatNumber);
            } else if (seat.status === 'HELD') {
              const hold = seat.holds[0];
              if (!hold || !holdBelongsToHolder(hold, holder)) heldByOther.push(seat.seat.seatNumber);
            }
          }
          if (booked.length > 0) {
            throw AppError.conflict('SEAT_UNAVAILABLE', `Seat(s) ${booked.join(', ')} are already booked`, { seatNumbers: booked });
          }
          if (heldByOther.length > 0) {
            throw AppError.conflict('SEAT_HELD', `Seat(s) ${heldByOther.join(', ')} are temporarily reserved by another passenger`, {
              seatNumbers: heldByOther,
            });
          }

          // Per-user active seat limit for this departure.
          const ownOtherHolds = await tx.seatHold.count({
            where: {
              ...holderWhere(holder),
              status: 'ACTIVE',
              expiresAt: { gt: now },
              scheduleSeat: { scheduleId: schedule.id, seatId: { notIn: seatIds } },
            },
          });
          if (ownOtherHolds + seatIds.length > settings.maxSeatsPerBooking) {
            throw new AppError('TOO_MANY_SEATS', `You can book up to ${settings.maxSeatsPerBooking} seats on this departure`, 400);
          }

          const quote = await this.pricing.quote(
            {
              scheduleId: schedule.id,
              seatIds: freshSeats.map((s) => s.seatId),
              promoCode: input.promoCode || undefined,
              includeFee: true,
            },
            tx,
          );

          if (quote.promoCode) {
            const claimed = await tx.$executeRaw`
              UPDATE "PromoCode" SET "usedCount" = "usedCount" + 1
              WHERE "code" = ${quote.promoCode} AND "active" = true AND ("validFrom" IS NULL OR "validFrom" <= ${now}) AND ("validTo" IS NULL OR "validTo" >= ${now})
                AND ("usageLimit" IS NULL OR "usedCount" < "usageLimit")`;
            if (claimed === 0) {
              throw new AppError('INVALID_PROMO', 'This promo code is no longer valid', 400);
            }
          }

          const expiresAt = new Date(now.getTime() + settings.holdMinutes * 60_000);
          const priceBySeatId = new Map(quote.items.map((item) => [item.seatId, item]));
          const holdIds: { scheduleSeatId: string; seatId: string; seatNumber: string; holdId: string }[] = [];

          for (const seat of freshSeats) {
            const existingHold = seat.holds.find((h) => holdBelongsToHolder(h, holder));
            let holdId: string;
            if (existingHold) {
              await tx.seatHold.update({
                where: { id: existingHold.id },
                data: {
                  expiresAt,
                  ...(holder.userId ? { userId: holder.userId, guestSessionId: null } : {}),
                },
              });
              holdId = existingHold.id;
            } else {
              const created = await tx.seatHold.create({
                data: {
                  scheduleSeatId: seat.id,
                  userId: holder.userId,
                  guestSessionId: holder.userId ? null : holder.guestSessionId,
                  status: 'ACTIVE',
                  expiresAt,
                },
              });
              holdId = created.id;
            }
            await tx.scheduleSeat.update({ where: { id: seat.id }, data: { status: 'HELD', holdExpiresAt: expiresAt } });
            holdIds.push({ scheduleSeatId: seat.id, seatId: seat.seatId, seatNumber: seat.seat.seatNumber, holdId });
          }

          const reference = await this.uniqueReference(tx);
          const finalPassengers = freshSeats.map((seat, index) => {
            const passenger = passengersBySeat.get(seat.seatId) ?? input.passengers[index];
            const item = priceBySeatId.get(seat.seatId);
            if (!passenger) throw AppError.conflict('SEAT_HELD', 'Passenger details are missing for one of the selected seats');
            if (!item) throw new AppError('PRICE_NOT_FOUND', `No fare could be calculated for seat ${seat.seat.seatNumber}`, 400);
            return {
              fullName: passenger.fullName.trim(),
              email: passenger.email ?? '',
              phone: passenger.phone ?? '',
              gender: passenger.gender,
              nicPassport: passenger.nicPassport?.trim() || null,
              seatNumber: seat.seat.seatNumber,
              scheduleSeatId: seat.id,
              activeSeatKey: seat.id,
              price: item.price,
              seatCategory: item.category,
            };
          });

          const snapshot = {
            quote: {
              items: quote.items,
              subtotal: quote.subtotal,
              discountAmount: quote.discountAmount,
              surchargeAmount: quote.surchargeAmount,
              promoDiscount: quote.promoDiscount,
              promoCode: quote.promoCode,
              bookingFee: quote.bookingFee,
              total: quote.total,
              currency: quote.currency,
            },
            schedule: {
              id: schedule.id,
              departAt: schedule.departAt.toISOString(),
              arriveAt: schedule.arriveAt.toISOString(),
              busName: schedule.bus.name,
              registrationNumber: schedule.bus.registrationNumber,
              busType: schedule.bus.busType,
              origin: schedule.route.origin,
              destination: schedule.route.destination,
            },
            contact: { email: contactEmail, phone: contactPhone },
          };

          const booking = await tx.booking.create({
            data: {
              reference,
              userId,
              guestSessionId: holder.userId ? null : holder.guestSessionId,
              guestTokenHash,
              scheduleId: schedule.id,
              status: 'PENDING',
              seatsCount: freshSeats.length,
              subtotal: quote.subtotal,
              discountAmount: quote.discountAmount,
              surchargeAmount: quote.surchargeAmount,
              promoDiscount: quote.promoDiscount,
              promoCode: quote.promoCode,
              bookingFee: quote.bookingFee,
              totalAmount: quote.total,
              currency: quote.currency,
              contactEmail,
              contactPhone,
              expiresAt,
              priceSnapshot: snapshot as unknown as Prisma.InputJsonValue,
              passengers: { create: finalPassengers },
            },
            include: bookingInclude,
          });

          await this.audit.record(
            {
              userId: userId ?? null,
              action: 'booking.create',
              entity: 'Booking',
              entityId: booking.id,
              metadata: { reference, scheduleId: schedule.id, seats: freshSeats.map((s) => s.seat.seatNumber), total: quote.total },
              ip: meta.ip,
              userAgent: meta.userAgent,
            },
            tx,
          );

          return { bookingId: booking.id, scheduleId: schedule.id, expiresAt, holdIds };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20000 },
      ),
    ).catch((error) => {
      if (error instanceof AppError) throw error;
      throw this.translateTxError(error);
    });

    const ttl = Math.max(1, Math.ceil((result.expiresAt.getTime() - Date.now()) / 1000));
    for (const h of result.holdIds) {
      await this.redis.set(seatLockRedisKey(result.scheduleId, h.seatId), h.holdId, ttl);
    }
    this.realtime.emitSeatUpdate(result.scheduleId, {
      action: 'HELD',
      seats: result.holdIds.map((h) => ({ scheduleSeatId: h.scheduleSeatId, seatId: h.seatId, seatNumber: h.seatNumber, status: 'HELD' as const })),
      expiresAt: result.expiresAt.toISOString(),
      heldByUserId: userId,
    });
    const actor: Actor = userId
      ? { id: userId, role: 'CUSTOMER' }
      : { role: 'CUSTOMER', guestToken: guestToken ?? undefined };
    const dto = await this.findOne(result.bookingId, actor);
    if (userId) this.realtime.emitBookingUpdate(userId, { bookingId: dto.id, status: dto.status, reference: dto.reference });
    return guestToken ? { ...dto, guestAccessToken: guestToken } : dto;
  }

  private translateTxError(error: unknown): unknown {
    const code = (error as { code?: string }).code;
    const message = (error as { message?: string }).message ?? '';
    if (code === 'P2002' && /activeSeatKey/i.test(message)) {
      return AppError.conflict('SEAT_HELD', 'One or more selected seats were just reserved by another passenger. Please refresh and try again.');
    }
    return error;
  }

  /**
   * Marks a booking as paid/confirmed inside the payment transaction. This is
   * idempotent and expects the caller to have already claimed the payment row
   * (PENDING -> SUCCESS) in the same transaction.
   */
  async confirmPaidInTransaction(tx: Prisma.TransactionClient, bookingId: string): Promise<ConfirmPaidResult> {
    const booking = await tx.booking.findUnique({
      where: { id: bookingId },
      include: {
        schedule: { include: { route: true, bus: true } },
        passengers: true,
        payment: true,
      },
    });
    if (!booking) throw AppError.notFound('Booking');
    if (booking.status === 'CONFIRMED') {
      await issueTicketForBooking(tx, booking.id);
      return {
        justConfirmed: false,
        bookingId: booking.id,
        userId: booking.userId,
        reference: booking.reference,
        scheduleId: booking.scheduleId,
        totalAmount: toNumber(booking.totalAmount),
        alreadyPaidAt: booking.confirmedAt,
      };
    }
    if (booking.status !== 'PENDING') {
      throw new AppError('BOOKING_NOT_PAYABLE', `Booking is ${booking.status.toLowerCase()} and cannot be confirmed`, 409);
    }

    const now = new Date();
    const seatRowIds = booking.passengers.map((p) => p.scheduleSeatId);
    await tx.$queryRaw`SELECT "id" FROM "ScheduleSeat" WHERE "id" = ANY(${seatRowIds}::text[]) ORDER BY "id" FOR UPDATE`;

    const seats = await tx.scheduleSeat.findMany({
      where: { id: { in: seatRowIds } },
      include: {
        seat: { select: { seatNumber: true } },
        holds: { where: { status: 'ACTIVE' } },
        bookingPassengers: { where: { activeSeatKey: { not: null }, bookingId: { not: booking.id } }, select: { id: true } },
      },
    });
    if (seats.length !== seatRowIds.length) {
      throw new AppError('SEAT_NOT_FOUND', 'Reserved seats no longer exist on this schedule', 409);
    }
    const stolen = seats.filter(
      (s) =>
        s.bookingPassengers.length > 0 ||
        s.status === 'BLOCKED' ||
        (s.status === 'BOOKED' && s.bookingPassengers.length > 0) ||
        (s.status === 'HELD' &&
          !s.holds.some((h) =>
            booking.userId ? h.userId === booking.userId : Boolean(booking.guestSessionId) && h.guestSessionId === booking.guestSessionId,
          )),
    );
    if (stolen.length > 0) {
      throw AppError.conflict(
        'SEATS_NO_LONGER_AVAILABLE',
        `Seat(s) ${stolen.map((s) => s.seat.seatNumber).join(', ')} are no longer available. Please choose another departure or seats.`,
        { seatNumbers: stolen.map((s) => s.seat.seatNumber) },
      );
    }

    await tx.scheduleSeat.updateMany({
      where: { id: { in: seatRowIds } },
      data: { status: 'BOOKED', holdExpiresAt: null },
    });
    await tx.seatHold.updateMany({
      where: { scheduleSeatId: { in: seatRowIds }, status: 'ACTIVE' },
      data: { status: 'CONSUMED', consumedAt: now },
    });
    await tx.booking.update({
      where: { id: booking.id },
      data: { status: 'CONFIRMED', confirmedAt: now, expiresAt: null },
    });
    const ticket = await issueTicketForBooking(tx, booking.id, now);
    void ticket;

    return {
      justConfirmed: true,
      bookingId: booking.id,
      userId: booking.userId,
      reference: booking.reference,
      scheduleId: booking.scheduleId,
      totalAmount: toNumber(booking.totalAmount),
      alreadyPaidAt: null,
    };
  }

  async listMine(userId: string, query: { page: number; pageSize: number; status?: string; search?: string }): Promise<Paginated<BookingDto>> {
    const where: Prisma.BookingWhereInput = {
      userId,
      ...(query.status ? { status: query.status as Prisma.EnumBookingStatusFilter['equals'] } : {}),
      ...(query.search
        ? {
            OR: [
              { reference: { contains: query.search, mode: 'insensitive' } },
              { passengers: { some: { fullName: { contains: query.search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        include: bookingInclude,
        orderBy: { createdAt: 'desc' },
        ...pageArgs(query.page, query.pageSize),
      }),
      this.prisma.booking.count({ where }),
    ]);
    return { items: rows.map(toBookingDto), meta: buildPaginationMeta(query.page, query.pageSize, total) };
  }

  async listAdmin(query: BookingListQuery): Promise<Paginated<BookingDto>> {
    const where: Prisma.BookingWhereInput = {
      ...(query.status ? { status: query.status as Prisma.EnumBookingStatusFilter['equals'] } : {}),
      ...(query.scheduleId ? { scheduleId: query.scheduleId } : {}),
      ...(query.paymentStatus ? { payment: { is: { status: query.paymentStatus } } } : {}),
      ...(query.search
        ? {
            OR: [
              { reference: { contains: query.search, mode: 'insensitive' } },
              { contactEmail: { contains: query.search, mode: 'insensitive' } },
              { contactPhone: { contains: query.search, mode: 'insensitive' } },
              { user: { email: { contains: query.search, mode: 'insensitive' } } },
              { user: { fullName: { contains: query.search, mode: 'insensitive' } } },
              { passengers: { some: { fullName: { contains: query.search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
      ...(query.dateFrom || query.dateTo
        ? {
            createdAt: {
              ...(query.dateFrom ? { gte: colomboDayRange(query.dateFrom).start } : {}),
              ...(query.dateTo ? { lte: colomboDayRange(query.dateTo).end } : {}),
            },
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        include: bookingInclude,
        orderBy: { createdAt: 'desc' },
        ...pageArgs(query.page, query.pageSize),
      }),
      this.prisma.booking.count({ where }),
    ]);
    return { items: rows.map(toBookingDto), meta: buildPaginationMeta(query.page, query.pageSize, total) };
  }

  async findOne(id: string, actor: Actor): Promise<BookingDto> {
    const booking = await this.prisma.booking.findUnique({ where: { id }, include: bookingInclude });
    if (!booking) throw AppError.notFound('Booking');
    if (!this.canAccess(booking, actor)) throw AppError.notFound('Booking');
    return toBookingDto(booking);
  }

  async findByReference(reference: string, actor: Actor): Promise<BookingDto> {
    const booking = await this.prisma.booking.findUnique({ where: { reference }, include: bookingInclude });
    if (!booking) throw AppError.notFound('Booking');
    if (!this.canAccess(booking, actor)) throw AppError.notFound('Booking');
    return toBookingDto(booking);
  }

  /**
   * Recovers guest access using a booking reference plus the email or phone
   * used for the booking, then rotates the guest access token.
   */
  async lookupGuest(
    input: { reference: string; email?: string; phone?: string },
  ): Promise<BookingDto> {
    const booking = await this.prisma.booking.findUnique({ where: { reference: input.reference }, include: bookingInclude });
    if (!booking || booking.userId) throw AppError.notFound('Booking');
    const emailMatch =
      Boolean(input.email) &&
      [booking.contactEmail, ...booking.passengers.map((p) => p.email)]
        .filter(Boolean)
        .some((value) => value.toLowerCase() === input.email!.toLowerCase());
    const phoneDigits = (value: string) => value.replace(/\D/g, '');
    const inputPhone = input.phone ? phoneDigits(input.phone) : '';
    const phoneMatch =
      Boolean(inputPhone) &&
      [booking.contactPhone, ...booking.passengers.map((p) => p.phone)]
        .filter(Boolean)
        .some((value) => {
          const digits = phoneDigits(value);
          return digits === inputPhone || (inputPhone.length >= 9 && digits.endsWith(inputPhone.slice(-9)));
        });
    if (!emailMatch && !phoneMatch) throw AppError.notFound('Booking');
    const guestToken = newGuestBookingToken();
    const updated = await this.prisma.booking.update({
      where: { id: booking.id },
      data: { guestTokenHash: hashGuestBookingToken(guestToken) },
      include: bookingInclude,
    });
    return { ...toBookingDto(updated), guestAccessToken: guestToken };
  }

  async findRawById(id: string): Promise<BookingWithRelations> {
    const booking = await this.prisma.booking.findUnique({ where: { id }, include: bookingInclude });
    if (!booking) throw AppError.notFound('Booking');
    return booking;
  }

  /**
   * Expires unpaid bookings past their payment window, releasing seats and
   * cancelling pending payments. Safe to run repeatedly and concurrently.
   */
  async expirePendingBookings(batchSize = 100): Promise<{ expired: number; releasedSeats: number }> {
    const now = new Date();
    const due = await this.prisma.booking.findMany({
      where: { status: 'PENDING', expiresAt: { lte: now } },
      select: { id: true },
      orderBy: { expiresAt: 'asc' },
      take: batchSize,
    });
    let expired = 0;
    let releasedSeats = 0;
    for (const { id } of due) {
      try {
        const outcome = await this.prisma.$transaction(
          async (tx) => {
            const claim = await tx.booking.updateMany({
              where: { id, status: 'PENDING' },
              data: { status: 'EXPIRED', cancelledAt: now, cancellationReason: 'Payment window expired' },
            });
            if (claim.count === 0) return null;
            const booking = await tx.booking.findUnique({
              where: { id },
              include: {
                passengers: { include: { scheduleSeat: { include: { seat: { select: { seatNumber: true } } } } } },
                payment: true,
                schedule: { include: { route: true } },
              },
            });
            if (!booking) return null;
            const seatRowIds = booking.passengers.map((p) => p.scheduleSeatId);
            await tx.bookingPassenger.updateMany({ where: { bookingId: id }, data: { activeSeatKey: null } });
            await tx.seatHold.updateMany({
              where: { scheduleSeatId: { in: seatRowIds }, status: 'ACTIVE', expiresAt: { lte: now } },
              data: { status: 'EXPIRED' },
            });
            const candidates = await tx.scheduleSeat.findMany({
              where: {
                id: { in: seatRowIds },
                status: 'HELD',
                bookingPassengers: { none: { activeSeatKey: { not: null } } },
                holds: { none: { status: 'ACTIVE', expiresAt: { gt: now } } },
                OR: [{ holdExpiresAt: { lte: now } }, { holdExpiresAt: null }],
              },
              include: { seat: { select: { seatNumber: true } } },
            });
            const candIds = candidates.map((c) => c.id);
            if (candIds.length > 0) {
              await tx.scheduleSeat.updateMany({ where: { id: { in: candIds } }, data: { status: 'AVAILABLE', holdExpiresAt: null } });
            }
            if (booking.payment && booking.payment.status === 'PENDING') {
              await tx.payment.update({
                where: { id: booking.payment.id },
                data: { status: 'CANCELLED', failureReason: 'Payment window expired' },
              });
              await tx.paymentTransaction.create({
                data: {
                  paymentId: booking.payment.id,
                  type: 'CANCEL',
                  status: 'SUCCESS',
                  amount: booking.payment.amount,
                  reference: `EXP-${booking.reference}`,
                  payload: { reason: 'booking_expired' },
                },
              });
            }
            if (booking.promoCode) {
              await tx.promoCode.updateMany({ where: { code: booking.promoCode, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } });
            }
            return {
              booking,
              released: candidates.map((c) => ({ scheduleSeatId: c.id, seatId: c.seatId, seatNumber: c.seat.seatNumber })),
            };
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15000 },
        );
        if (!outcome) continue;
        const { booking, released } = outcome;
        expired += 1;
        releasedSeats += released.length;
        for (const seat of released) {
          await this.redis.del(seatLockRedisKey(booking.scheduleId, seat.seatId));
        }
        if (released.length > 0) {
          this.realtime.emitSeatUpdate(booking.scheduleId, {
            action: 'RELEASED',
            seats: released.map((s) => ({ ...s, status: 'AVAILABLE' as const })),
            expiresAt: null,
            reason: 'BOOKING_EXPIRED',
          });
        }
        if (booking.userId) {
          this.realtime.emitBookingUpdate(booking.userId, { bookingId: booking.id, status: 'EXPIRED', reference: booking.reference });
        }
        const departure = formatColomboDateTime(booking.schedule.departAt);
        const message = `Your booking ${booking.reference} for ${booking.schedule.route.origin} → ${booking.schedule.route.destination} on ${departure} expired before payment and your seats were released.`;
        const cta = { label: 'Search buses', url: `${process.env.WEB_ORIGIN ?? 'http://localhost:3000'}/buses` };
        if (booking.userId) {
          await this.notifications
            .create({
              userId: booking.userId,
              type: 'BOOKING_EXPIRED',
              title: 'Booking expired',
              message,
              data: { bookingId: booking.id, reference: booking.reference, scheduleId: booking.scheduleId },
              emailCta: cta,
            })
            .catch(() => undefined);
        } else {
          await this.notifications
            .sendGuest({
              email: guestContactEmail(booking),
              phone: guestContactPhone(booking),
              title: 'Booking expired',
              message,
              emailCta: cta,
            })
            .catch(() => undefined);
        }
      } catch {
        // Serializable conflicts are retried on the next sweep tick.
      }
    }
    return { expired, releasedSeats };
  }

  async cancelBooking(id: string, actor: Actor, reasonInput: string | undefined, meta: RequestMeta): Promise<BookingDto> {
    const existing = await this.prisma.booking.findUnique({
      where: { id },
      include: { schedule: { include: { route: true } }, payment: true, passengers: true },
    });
    if (!existing) throw AppError.notFound('Booking');
    if (!this.canAccess(existing, actor)) throw AppError.notFound('Booking');
    if (existing.status !== 'PENDING' && existing.status !== 'CONFIRMED') {
      throw AppError.conflict('BOOKING_NOT_CANCELLABLE', `This booking is already ${existing.status.toLowerCase()}`);
    }
    if (existing.schedule.status === 'COMPLETED' || existing.schedule.departAt.getTime() <= Date.now()) {
      throw new AppError('JOURNEY_STARTED', 'This journey has already departed and can no longer be cancelled', 400);
    }
    const reason = reasonInput?.trim() || (this.isStaff(actor) ? 'Cancelled by operator' : 'Cancelled by customer');

    const outcome = await withSerializableRetry(() =>
      this.prisma.$transaction(
        async (tx) => {
          const now = new Date();
          const current = await tx.booking.findUnique({
            where: { id },
            include: { payment: true, passengers: true, schedule: { include: { route: true } } },
          });
          if (!current) throw AppError.notFound('Booking');
          if (current.status !== 'PENDING' && current.status !== 'CONFIRMED') {
            throw AppError.conflict('BOOKING_NOT_CANCELLABLE', `This booking is already ${current.status.toLowerCase()}`);
          }
          const wasConfirmed = current.status === 'CONFIRMED';
          const seatRowIds = current.passengers.map((p) => p.scheduleSeatId);
          await tx.$queryRaw`SELECT "id" FROM "ScheduleSeat" WHERE "id" = ANY(${seatRowIds}::text[]) ORDER BY "id" FOR UPDATE`;
          await tx.$queryRaw`SELECT "id" FROM "Booking" WHERE "id" = ${id} FOR UPDATE`;

          let expectedRefund = 0;
          let settledRefund = 0;
          let finalPaymentStatus: string | null = null;
          if (current.payment) {
            const refundOutcome = await refundPaymentInTransaction(
              tx,
              current.payment,
              `REF-${current.reference}`,
              { reason, bookingId: id, cancelledBy: actor.id ?? null },
            );
            expectedRefund = refundOutcome.expectedRefund;
            settledRefund = refundOutcome.settledRefund;
            finalPaymentStatus = refundOutcome.finalStatus;
          } else if (wasConfirmed) {
            expectedRefund = toNumber(current.totalAmount);
          }

          const claim = await tx.booking.updateMany({
            where: { id, status: current.status },
            data: {
              status: 'CANCELLED',
              cancelledAt: now,
              cancellationReason: reason,
              refundAmount: expectedRefund,
              expiresAt: null,
            },
          });
          if (claim.count === 0) {
            throw AppError.conflict('BOOKING_NOT_CANCELLABLE', 'Booking status changed while cancelling. Please try again.');
          }
          await tx.bookingPassenger.updateMany({ where: { bookingId: id }, data: { activeSeatKey: null } });
          await tx.seatHold.updateMany({
            where: { scheduleSeatId: { in: seatRowIds }, status: 'ACTIVE' },
            data: { status: 'RELEASED', releasedAt: now },
          });
          const stillHeld = await tx.scheduleSeat.findMany({
            where: {
              id: { in: seatRowIds },
              status: { in: ['HELD', 'BOOKED'] },
              bookingPassengers: { none: { activeSeatKey: { not: null } } },
            },
            include: { seat: { select: { seatNumber: true } } },
          });
          const releaseIds = stillHeld.map((s) => s.id);
          if (releaseIds.length > 0) {
            await tx.scheduleSeat.updateMany({ where: { id: { in: releaseIds } }, data: { status: 'AVAILABLE', holdExpiresAt: null } });
          }
          if (current.promoCode) {
            await tx.promoCode.updateMany({ where: { code: current.promoCode, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } });
          }
          await this.audit.record(
            {
              userId: actor.id ?? null,
              action: 'booking.cancel',
              entity: 'Booking',
              entityId: id,
              metadata: { reference: current.reference, reason, wasConfirmed, expectedRefund, settledRefund, finalPaymentStatus },
              ip: meta.ip,
              userAgent: meta.userAgent,
            },
            tx,
          );
          return {
            bookingId: id,
            userId: current.userId,
            guestSessionId: current.guestSessionId,
            contactEmail: current.contactEmail,
            contactPhone: current.contactPhone,
            passengerContacts: current.passengers.map((p) => ({ email: p.email, phone: p.phone })),
            reference: current.reference,
            scheduleId: current.scheduleId,
            wasConfirmed,
            expectedRefund,
            settledRefund,
            finalPaymentStatus,
            seats: stillHeld.map((s) => ({ scheduleSeatId: s.id, seatId: s.seatId, seatNumber: s.seat.seatNumber })),
            route: `${current.schedule.route.origin} → ${current.schedule.route.destination}`,
            departAt: current.schedule.departAt,
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15000 },
      ),
    ).catch((error) => {
      throw this.translateTxError(error);
    });

    for (const seat of outcome.seats) {
      await this.redis.del(seatLockRedisKey(outcome.scheduleId, seat.seatId));
    }
    this.realtime.emitSeatUpdate(outcome.scheduleId, {
      action: 'RELEASED',
      seats: outcome.seats.map((s) => ({ ...s, status: 'AVAILABLE' as const })),
      expiresAt: null,
      reason: 'BOOKING_CANCELLED',
    });
    if (outcome.userId) {
      this.realtime.emitBookingUpdate(outcome.userId, { bookingId: outcome.bookingId, status: 'CANCELLED', reference: outcome.reference });
    }

    const refundLine =
      outcome.expectedRefund > 0
        ? outcome.finalPaymentStatus === 'REFUNDED'
          ? ` A refund of LKR ${outcome.expectedRefund.toLocaleString()} has been processed to your original payment method.`
          : ` A refund of LKR ${outcome.expectedRefund.toLocaleString()} has been initiated and is pending settlement via the payment provider.`
        : '';
    const cancelMessage = `Your booking ${outcome.reference} for ${outcome.route} on ${formatColomboDateTime(outcome.departAt)} has been cancelled.${refundLine}`;
    if (outcome.userId) {
      await this.notifications
        .create({
          userId: outcome.userId,
          type: 'BOOKING_CANCELLED',
          title: 'Booking cancelled',
          message: cancelMessage,
          data: {
            bookingId: outcome.bookingId,
            reference: outcome.reference,
            refundAmount: outcome.expectedRefund,
            refundStatus: outcome.finalPaymentStatus,
            reason,
          },
          emailCta: { label: 'View my bookings', url: `${process.env.WEB_ORIGIN ?? 'http://localhost:3000'}/my-bookings/${outcome.bookingId}` },
        })
        .catch(() => undefined);
    } else {
      await this.notifications
        .sendGuest({
          email: guestContactEmail({ contactEmail: outcome.contactEmail, passengers: outcome.passengerContacts }),
          phone: guestContactPhone({ contactPhone: outcome.contactPhone, passengers: outcome.passengerContacts }),
          title: 'Booking cancelled',
          message: cancelMessage,
          emailCta: { label: 'Find my booking', url: `${process.env.WEB_ORIGIN ?? 'http://localhost:3000'}/find-booking?reference=${encodeURIComponent(outcome.reference)}` },
        })
        .catch(() => undefined);
    }
    if (outcome.expectedRefund > 0 && outcome.finalPaymentStatus === 'REFUNDED') {
      if (outcome.userId) {
        await this.notifications
          .create({
            userId: outcome.userId,
            type: 'REFUND_PROCESSED',
            title: 'Refund processed',
            message: `A refund of LKR ${outcome.expectedRefund.toLocaleString()} for booking ${outcome.reference} has been completed to your original payment method.`,
            data: { bookingId: outcome.bookingId, reference: outcome.reference, amount: outcome.expectedRefund },
            email: false,
          })
          .catch(() => undefined);
      } else {
        await this.notifications
          .sendGuest({
            email: guestContactEmail({ contactEmail: outcome.contactEmail, passengers: outcome.passengerContacts }),
            phone: null,
            title: 'Refund processed',
            message: `A refund of LKR ${outcome.expectedRefund.toLocaleString()} for booking ${outcome.reference} has been completed to your original payment method.`,
          })
          .catch(() => undefined);
      }
    }
    return this.findOne(id, actor);
  }
}
