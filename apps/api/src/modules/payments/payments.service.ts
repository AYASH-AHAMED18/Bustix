import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PaymentDto, PaymentProviderName, PaymentStatus } from '@bustix/shared-types';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../database/redis.service';
import { BookingsService, type Actor } from '../bookings/bookings.service';
import { toPaymentDto } from '../bookings/bookings.mapper';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { AuditService } from '../audit/audit.service';
import { normalizePassengerGender } from '../../common/passenger-gender';
import { AppError, type Paginated } from '../../common/http';
import { buildPaginationMeta, pageArgs } from '../../common/pagination.util';
import { randomCode, randomToken } from '../../common/crypto.util';
import { toNumber } from '../../common/money.util';
import { colomboDayRange, formatColomboDateTime } from '../../common/time.util';
import { refundPaymentInTransaction } from '../../common/refund.util';
import type { RequestMeta } from '../../common/request-meta';
import { resolvePaymentConfig } from '../../common/payment-config';
import {
  canAccessBooking,
  guestContactEmail,
  guestContactPhone,
  guestTokenFromRequest,
} from '../../common/guest.util';
import { getActiveProvider, getProviderByName, type WebhookResult } from './payments.provider';
import { seatLockRedisKey } from '../seat-locks/seat-locks.service';

type PaymentWithTxn = Prisma.PaymentGetPayload<{ include: { transactions: { orderBy: { createdAt: 'desc' } } } }>;

export interface InitiatePaymentResult {
  payment: PaymentDto;
  provider: PaymentProviderName;
  mode: 'live' | 'sandbox';
  checkoutUrl: string;
  fields?: Record<string, string>;
}

export interface PaymentStatusResult {
  payment: PaymentDto | null;
  bookingId: string;
  bookingReference: string;
  bookingStatus: string;
  expiresAt: string | null;
  isGuest?: boolean;
  bookingSummary?: {
    reference: string;
    origin: string;
    destination: string;
    busName: string;
    departAt: string;
    seatNumbers: string[];
    passengerNames: string[];
    contactEmail: string;
    contactPhone: string;
    totalAmount: number;
    currency: string;
  };
}

export interface AdminPaymentDto extends PaymentDto {
  bookingReference: string;
  bookingStatus: string;
  userName: string;
  userEmail: string;
  scheduleRoute: string;
}

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly bookings: BookingsService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
    private readonly audit: AuditService,
  ) {}

  async initiate(actor: Actor, bookingId: string, meta: RequestMeta): Promise<InitiatePaymentResult> {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { passengers: true, payment: true, schedule: { include: { route: true, bus: true } }, user: true },
    });
    if (!booking) throw AppError.notFound('Booking');
    if (!canAccessBooking(booking, actor)) throw AppError.notFound('Booking');
    if (booking.status === 'CONFIRMED') {
      throw AppError.conflict('BOOKING_ALREADY_PAID', 'This booking is already confirmed and paid');
    }
    if (booking.status !== 'PENDING') {
      throw new AppError('BOOKING_NOT_PAYABLE', `This booking is ${booking.status.toLowerCase()} and cannot be paid`, 409);
    }
    if (booking.expiresAt && booking.expiresAt.getTime() <= Date.now()) {
      throw new AppError('BOOKING_EXPIRED', 'Your seat hold has expired. Please select seats again.', 409);
    }

    const now = new Date();
    const { provider, config } = getActiveProvider();
    const amount = toNumber(booking.totalAmount);
    const currency = booking.currency;

    const payment = await this.prisma.$transaction(async (tx) => {
      const fresh = await tx.booking.findUnique({ where: { id: bookingId }, select: { status: true, expiresAt: true, totalAmount: true, currency: true } });
      if (!fresh) throw AppError.notFound('Booking');
      if (fresh.status !== 'PENDING') {
        throw new AppError('BOOKING_NOT_PAYABLE', `This booking is ${fresh.status.toLowerCase()} and cannot be paid`, 409);
      }
      if (fresh.expiresAt && fresh.expiresAt.getTime() <= now.getTime()) {
        throw new AppError('BOOKING_EXPIRED', 'Your seat hold has expired. Please select seats again.', 409);
      }
      const existing = await tx.payment.findUnique({ where: { bookingId } });
      if (existing && ['SUCCESS', 'REFUNDED', 'REFUND_PENDING'].includes(existing.status)) {
        throw AppError.conflict('BOOKING_ALREADY_PAID', 'A completed payment already exists for this booking');
      }
      const providerRef = provider.name === 'SANDBOX' ? undefined : `BTX${randomCode(8)}${randomCode(2)}`;
      const base = existing
        ? await tx.payment.update({
            where: { id: existing.id },
            data: {
              provider: provider.name,
              amount: fresh.totalAmount,
              currency: fresh.currency,
              status: 'PENDING',
              failureReason: null,
              paidAt: null,
              checkoutToken: randomToken(16),
              checkoutUrl: null,
              ...(providerRef ? { providerRef } : {}),
            },
          })
        : await tx.payment.create({
            data: {
              bookingId,
              userId: booking.userId,
              provider: provider.name,
              amount: fresh.totalAmount,
              currency: fresh.currency,
              status: 'PENDING',
              checkoutToken: randomToken(16),
            },
          });
      const orderId = providerRef ?? `SBX-${base.id}`;
      const updated = providerRef ? base : await tx.payment.update({ where: { id: base.id }, data: { providerRef: orderId } });
      await tx.paymentTransaction.create({
        data: {
          paymentId: base.id,
          type: 'INITIATE',
          status: 'SUCCESS',
          amount: fresh.totalAmount,
          reference: providerRef ?? orderId,
          payload: { provider: provider.name, mode: config.mode } as Prisma.InputJsonValue,
        },
      });
      await this.audit.record(
        {
          userId: actor.id ?? null,
          action: 'payment.initiate',
          entity: 'Payment',
          entityId: base.id,
          metadata: { bookingId, reference: booking.reference, provider: provider.name, amount },
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
        tx,
      );
      return updated;
    });

    const leadPassenger = booking.passengers[0];
    const customerName = booking.user?.fullName ?? leadPassenger?.fullName ?? 'Guest Passenger';
    const [firstName, ...restName] = customerName.split(' ');
    const customerEmail =
      booking.contactEmail || leadPassenger?.email || booking.user?.email || `guest-${booking.reference.toLowerCase()}@bustix.local`;
    const customerPhone = booking.contactPhone || leadPassenger?.phone || '0770000000';
    let checkout;
    try {
      checkout = await provider.createCheckout({
        paymentId: payment.id,
        orderId: payment.providerRef as string,
        bookingReference: booking.reference,
        amount,
        currency,
        items: `Bustix bus ticket – ${booking.schedule.route.origin} → ${booking.schedule.route.destination} (${booking.reference})`,
        customer: {
          firstName: firstName || 'Passenger',
          lastName: restName.join(' ') || '-',
          email: customerEmail,
          phone: customerPhone,
        },
      });
    } catch (error) {
      await this.prisma.payment.update({
        where: { id: payment.id },
        data: { status: 'FAILED', failureReason: 'Could not start checkout with the payment provider' },
      });
      throw new AppError('PAYMENT_INIT_FAILED', 'Could not start the payment session. Please try again.', 502, {
        cause: error instanceof Error ? error.message : undefined,
      });
    }
    const updatedPayment = await this.prisma.payment.update({
      where: { id: payment.id },
      data: { checkoutUrl: checkout.checkoutUrl },
      include: { transactions: { orderBy: { createdAt: 'desc' } } },
    });
    return {
      payment: toPaymentDto(updatedPayment),
      provider: provider.name,
      mode: config.mode,
      checkoutUrl: checkout.checkoutUrl,
      fields: checkout.fields,
    };
  }

  async sandboxComplete(actor: Actor, paymentId: string, outcome: 'success' | 'failure', meta: RequestMeta): Promise<PaymentStatusResult> {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId }, include: { booking: true } });
    if (!payment) throw AppError.notFound('Payment');
    if (!canAccessBooking(payment.booking, actor)) throw AppError.notFound('Payment');
    if (payment.provider !== 'SANDBOX') {
      throw new AppError('INVALID_PROVIDER', 'This payment is not using the sandbox provider', 400);
    }
    if (outcome === 'success') {
      if (payment.booking.expiresAt && payment.booking.expiresAt.getTime() <= Date.now() && payment.status === 'PENDING') {
        throw new AppError('BOOKING_EXPIRED', 'Your seat hold has expired. Please select seats again.', 409);
      }
      await this.settleSuccess(payment.id, `SBX-${payment.id}-${randomCode(6)}`, {
        source: 'sandbox',
        outcome: 'success',
        simulatedBy: actor.id ?? null,
      });
    } else {
      await this.settleFailure(payment.id, 'Payment failed in sandbox', { source: 'sandbox', outcome: 'failure', simulatedBy: actor.id ?? null });
    }
    void meta;
    return this.getStatus(actor, paymentId);
  }

  async getStatus(actor: Actor, paymentId: string): Promise<PaymentStatusResult> {
    const booking = await this.prisma.booking.findFirst({
      where: { payment: { is: { id: paymentId } } },
      include: {
        payment: { include: { transactions: { orderBy: { createdAt: 'desc' } } } },
        passengers: { orderBy: { seatNumber: 'asc' } },
        schedule: { include: { route: true, bus: true } },
      },
    });
    if (!booking || !booking.payment) throw AppError.notFound('Payment');
    if (!canAccessBooking(booking, actor)) throw AppError.notFound('Payment');
    return {
      payment: toPaymentDto(booking.payment),
      bookingId: booking.id,
      bookingReference: booking.reference,
      bookingStatus: booking.status,
      expiresAt: booking.expiresAt ? booking.expiresAt.toISOString() : null,
      isGuest: !booking.userId,
      bookingSummary: {
        reference: booking.reference,
        origin: booking.schedule.route.origin,
        destination: booking.schedule.route.destination,
        busName: booking.schedule.bus.name,
        departAt: booking.schedule.departAt.toISOString(),
        seatNumbers: booking.passengers.map((p) => p.seatNumber),
        passengerNames: booking.passengers.map((p) => p.fullName),
        contactEmail: booking.contactEmail,
        contactPhone: booking.contactPhone,
        totalAmount: toNumber(booking.totalAmount),
        currency: booking.currency,
      },
    };
  }

  private async settleSuccess(paymentId: string, providerTxnId: string | null, payload: Record<string, unknown>): Promise<{ state: string; bookingId: string }> {
    const outcome = await this.prisma.$transaction(
      async (tx) => {
        const payment = await tx.payment.findUnique({
          where: { id: paymentId },
          include: { booking: { include: { schedule: { include: { route: true } }, passengers: true } } },
        });
        if (!payment) throw AppError.notFound('Payment');
        if (['SUCCESS', 'REFUNDED', 'REFUND_PENDING'].includes(payment.status)) {
          return { state: 'already' as const, payment, booking: payment.booking };
        }
        const claim = await tx.payment.updateMany({
          where: { id: paymentId, status: { in: ['PENDING', 'FAILED', 'CANCELLED'] } },
          data: { status: 'SUCCESS', paidAt: new Date(), failureReason: null },
        });
        if (claim.count === 0) {
          const latest = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
          return { state: latest.status === 'SUCCESS' ? ('already' as const) : ('unknown' as const), payment: latest, booking: payment.booking };
        }
        await tx.paymentTransaction.create({
          data: {
            paymentId,
            type: 'PAYMENT',
            status: 'SUCCESS',
            amount: payment.amount,
            providerTxnId,
            reference: payment.providerRef,
            payload: payload as Prisma.InputJsonValue,
          },
        });
        try {
          const confirm = await this.bookings.confirmPaidInTransaction(tx, payment.bookingId);
          await this.audit.record(
            {
              userId: payment.userId,
              action: 'payment.success',
              entity: 'Payment',
              entityId: paymentId,
              metadata: { bookingId: payment.bookingId, reference: payment.booking.reference, amount: toNumber(payment.amount), providerTxnId },
            },
            tx,
          );
          return { state: confirm.justConfirmed ? ('confirmed' as const) : ('already_confirmed' as const), payment: { ...payment, status: 'SUCCESS' as const }, booking: payment.booking };
        } catch (error) {
          if (error instanceof AppError && error.code === 'BOOKING_NOT_PAYABLE') {
            const refund = await refundPaymentInTransaction(
              tx,
              { ...payment, status: 'SUCCESS' },
              `REF-LATE-${payment.booking.reference}`,
              { reason: 'booking_not_payable_after_payment', bookingStatus: payment.booking.status, providerTxnId },
            );
            await this.audit.record(
              {
                userId: payment.userId,
                action: 'payment.late_refund',
                entity: 'Payment',
                entityId: paymentId,
                metadata: { bookingId: payment.bookingId, reference: payment.booking.reference, refund },
              },
              tx,
            );
            return {
              state: 'late_refund' as const,
              payment: { ...payment, status: 'SUCCESS' as const },
              booking: payment.booking,
              refund,
            };
          }
          throw error;
        }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20000 },
    );

    const booking = outcome.booking;
    const route = `${booking.schedule.route.origin} → ${booking.schedule.route.destination}`;
    const departure = formatColomboDateTime(booking.schedule.departAt);
    const webOrigin = (process.env.WEB_ORIGIN ?? 'http://localhost:3000').replace(/\/$/, '');

    if (outcome.state === 'confirmed') {
      const seatRows = await this.prisma.bookingPassenger.findMany({
        where: { bookingId: booking.id },
        include: { scheduleSeat: { select: { id: true, seatId: true, scheduleId: true, seat: { select: { seatNumber: true } } } } },
      });
      const seats = seatRows.map((p) => ({
        scheduleSeatId: p.scheduleSeat.id,
        seatId: p.scheduleSeat.seatId,
        seatNumber: p.scheduleSeat.seat.seatNumber,
        passengerGender: normalizePassengerGender(p.gender),
      }));
      for (const s of seats) {
        await this.redis.del(seatLockRedisKey(booking.scheduleId, s.seatId));
      }
      this.realtime.emitSeatUpdate(booking.scheduleId, {
        action: 'BOOKED',
        seats: seats.map((s) => ({ ...s, status: 'BOOKED' as const })),
        expiresAt: null,
      });
      if (booking.userId) {
        this.realtime.emitBookingUpdate(booking.userId, { bookingId: booking.id, status: 'CONFIRMED', reference: booking.reference });
      }

      const ticket = await this.prisma.ticket.findUnique({ where: { bookingId: booking.id } });
      const confirmedMessage = `Your payment of LKR ${toNumber(booking.totalAmount).toLocaleString()} was successful. Booking ${booking.reference} for ${route} on ${departure} is confirmed.${ticket ? ` Ticket ${ticket.ticketNumber} is ready.` : ''}`;
      if (booking.userId) {
        await this.notifications
          .create({
            userId: booking.userId,
            type: 'BOOKING_CONFIRMED',
            title: 'Booking confirmed',
            message: confirmedMessage,
            data: {
              bookingId: booking.id,
              reference: booking.reference,
              ticketNumber: ticket?.ticketNumber ?? null,
              scheduleId: booking.scheduleId,
              amount: toNumber(booking.totalAmount),
            },
            emailCta: { label: 'View ticket', url: `${webOrigin}/booking-confirmation/${booking.id}` },
          })
          .catch(() => undefined);
        await this.notifications
          .create({
            userId: booking.userId,
            type: 'PAYMENT_SUCCESS',
            title: 'Payment successful',
            message: `We received LKR ${toNumber(booking.totalAmount).toLocaleString()} for booking ${booking.reference}.`,
            data: { bookingId: booking.id, reference: booking.reference, paymentId },
            email: false,
          })
          .catch(() => undefined);
      } else {
        await this.notifications
          .sendGuest({
            email: guestContactEmail(booking),
            phone: guestContactPhone(booking),
            title: 'Booking confirmed',
            message: `${confirmedMessage} Use booking reference ${booking.reference} with the email or phone on this booking to retrieve your ticket anytime.`,
            emailCta: {
              label: 'Find my booking',
              url: `${webOrigin}/find-booking?reference=${encodeURIComponent(booking.reference)}`,
            },
          })
          .catch(() => undefined);
      }
    } else if (outcome.state === 'late_refund') {
      const refund = (outcome as { refund?: { expectedRefund: number; finalStatus: string | null } }).refund;
      const expected = refund?.expectedRefund ?? toNumber(booking.totalAmount);
      const refundMessage = `We received your payment of LKR ${expected.toLocaleString()} for booking ${booking.reference}, but the booking was no longer payable (${booking.status.toLowerCase()}), so a full refund has been initiated to your original payment method.`;
      if (booking.userId) {
        this.realtime.emitBookingUpdate(booking.userId, { bookingId: booking.id, status: booking.status, reference: booking.reference });
        await this.notifications
          .create({
            userId: booking.userId,
            type: 'REFUND_PROCESSED',
            title: 'Payment refunded',
            message: refundMessage,
            data: { bookingId: booking.id, reference: booking.reference, amount: expected, refundStatus: refund?.finalStatus ?? null },
            emailCta: { label: 'View booking', url: `${webOrigin}/my-bookings/${booking.id}` },
          })
          .catch(() => undefined);
      } else {
        await this.notifications
          .sendGuest({
            email: guestContactEmail(booking),
            phone: guestContactPhone(booking),
            title: 'Payment refunded',
            message: refundMessage,
            emailCta: {
              label: 'Find my booking',
              url: `${webOrigin}/find-booking?reference=${encodeURIComponent(booking.reference)}`,
            },
          })
          .catch(() => undefined);
      }
    }
    return { state: outcome.state, bookingId: booking.id };
  }

  private async settleFailure(paymentId: string, reason: string, payload: Record<string, unknown>): Promise<{ state: string; bookingId: string }> {
    const outcome = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
        include: { booking: { include: { schedule: { include: { route: true } }, passengers: true } } },
      });
      if (!payment) throw AppError.notFound('Payment');
      if (payment.status !== 'PENDING') {
        return { state: 'skipped' as const, payment, booking: payment.booking };
      }
      const claim = await tx.payment.updateMany({
        where: { id: paymentId, status: 'PENDING' },
        data: { status: 'FAILED', failureReason: reason.slice(0, 250) },
      });
      if (claim.count === 0) return { state: 'skipped' as const, payment, booking: payment.booking };
      await tx.paymentTransaction.create({
        data: {
          paymentId,
          type: 'FAILURE',
          status: 'FAILED',
          amount: payment.amount,
          providerTxnId: null,
          reference: payment.providerRef,
          payload: { ...payload, reason } as Prisma.InputJsonValue,
        },
      });
      await this.audit.record(
        {
          userId: payment.userId,
          action: 'payment.failure',
          entity: 'Payment',
          entityId: paymentId,
          metadata: { bookingId: payment.bookingId, reference: payment.booking.reference, reason },
        },
        tx,
      );
      return { state: 'failed' as const, payment, booking: payment.booking };
    });

    if (outcome.state === 'failed') {
      const booking = outcome.booking;
      const webOrigin = (process.env.WEB_ORIGIN ?? 'http://localhost:3000').replace(/\/$/, '');
      const message = `Your payment for booking ${booking.reference} (${booking.schedule.route.origin} → ${booking.schedule.route.destination}) was not successful. Your seats are held until the booking expires – you can retry payment from your booking page.`;
      if (booking.userId) {
        this.realtime.emitBookingUpdate(booking.userId, { bookingId: booking.id, status: 'PENDING', paymentStatus: 'FAILED', reference: booking.reference });
        await this.notifications
          .create({
            userId: booking.userId,
            type: 'PAYMENT_FAILED',
            title: 'Payment failed',
            message,
            data: { bookingId: booking.id, reference: booking.reference, paymentId, reason },
            emailCta: { label: 'Retry payment', url: `${webOrigin}/my-bookings/${booking.id}` },
          })
          .catch(() => undefined);
      } else {
        await this.notifications
          .sendGuest({
            email: guestContactEmail(booking),
            phone: guestContactPhone(booking),
            title: 'Payment failed',
            message,
            emailCta: { label: 'Retry payment', url: `${webOrigin}/booking-confirmation/${booking.id}` },
          })
          .catch(() => undefined);
      }
    }
    return { state: outcome.state, bookingId: outcome.booking.id };
  }

  async handleWebhook(
    providerParam: string,
    body: Record<string, unknown>,
    headers: Record<string, string | string[] | undefined>,
    meta: RequestMeta,
  ): Promise<{ received: boolean; state?: string; outcome?: string; ignored?: boolean }> {
    const providerName = providerParam.toUpperCase();
    if (providerName !== 'PAYHERE' && providerName !== 'SANDBOX') {
      throw AppError.notFound('Payment provider');
    }
    const { provider } = getProviderByName(providerName);
    const result: WebhookResult = provider.parseWebhook(body, headers);
    if (!result.valid) {
      await this.audit.record({
        action: 'payment.webhook.invalid',
        entity: 'Payment',
        entityId: result.orderId ?? 'unknown',
        metadata: { provider: providerName, reason: result.reason },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      throw new AppError('INVALID_SIGNATURE', result.reason ?? 'Invalid webhook signature', 400);
    }
    if (!result.orderId) {
      throw new AppError('INVALID_WEBHOOK', 'Webhook is missing the order id', 400);
    }
    const payment = await this.prisma.payment.findUnique({ where: { providerRef: result.orderId } });
    if (!payment || payment.provider !== providerName) {
      await this.audit.record({
        action: 'payment.webhook.unknown_order',
        entity: 'Payment',
        entityId: result.orderId,
        metadata: { provider: providerName, outcome: result.outcome },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return { received: true, ignored: true };
    }
    await this.audit.record({
      action: 'payment.webhook.received',
      entity: 'Payment',
      entityId: payment.id,
      metadata: { provider: providerName, outcome: result.outcome, statusCode: result.statusCode },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    if (result.outcome === 'SUCCESS') {
      if (Number.isFinite(result.amount) && Math.abs(result.amount - toNumber(payment.amount)) > 0.01) {
        await this.settleFailure(payment.id, `Amount mismatch: expected ${toNumber(payment.amount).toFixed(2)}, received ${result.amount.toFixed(2)}`, {
          source: 'webhook',
          outcome: 'amount_mismatch',
          expectedAmount: toNumber(payment.amount),
          receivedAmount: result.amount,
        });
        await this.audit.record({
          action: 'payment.webhook.amount_mismatch',
          entity: 'Payment',
          entityId: payment.id,
          metadata: { expected: toNumber(payment.amount), received: result.amount },
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
        throw new AppError('PAYMENT_AMOUNT_MISMATCH', 'Webhook amount does not match the payment amount', 400);
      }
      const settled = await this.settleSuccess(payment.id, result.providerTxnId, {
        source: 'webhook',
        provider: providerName,
        outcome: result.outcome,
        statusCode: result.statusCode,
      });
      return { received: true, state: settled.state, outcome: result.outcome };
    }
    if (result.outcome === 'FAILED' || result.outcome === 'CANCELLED') {
      const settled = await this.settleFailure(payment.id, `Payment ${result.outcome.toLowerCase()} via ${providerName}`, {
        source: 'webhook',
        provider: providerName,
        outcome: result.outcome,
        statusCode: result.statusCode,
      });
      return { received: true, state: settled.state, outcome: result.outcome };
    }
    return { received: true, state: 'pending', outcome: result.outcome };
  }

  /**
   * Handles the browser return from PayHere (GET query params) idempotently
   * with the webhook, then builds the frontend redirect URL.
   */
  async handlePayHereReturn(query: Record<string, unknown>): Promise<string> {
    const webOrigin = (process.env.WEB_ORIGIN ?? 'http://localhost:3000').replace(/\/$/, '');
    const orderId = typeof query.order_id === 'string' ? query.order_id : null;
    let paymentId: string | null = null;
    let status = 'invalid';
    try {
      const provider = getProviderByName('PAYHERE').provider;
      const result = provider.parseWebhook(query, {});
      if (result.valid && result.orderId) {
        const payment = await this.prisma.payment.findUnique({ where: { providerRef: result.orderId } });
        if (payment && payment.provider === 'PAYHERE') {
          paymentId = payment.id;
          if (result.outcome === 'SUCCESS') {
            if (Number.isFinite(result.amount) && Math.abs(result.amount - toNumber(payment.amount)) <= 0.01) {
              await this.settleSuccess(payment.id, result.providerTxnId, { source: 'return', outcome: result.outcome, statusCode: result.statusCode });
              status = 'success';
            } else {
              status = 'mismatch';
            }
          } else if (result.outcome === 'FAILED' || result.outcome === 'CANCELLED') {
            await this.settleFailure(payment.id, `Payment ${result.outcome.toLowerCase()} via PAYHERE`, { source: 'return', outcome: result.outcome });
            status = result.outcome.toLowerCase();
          } else {
            status = 'pending';
          }
        }
      }
    } catch {
      status = 'error';
    }
    const params = new URLSearchParams();
    if (paymentId) params.set('paymentId', paymentId);
    if (orderId) params.set('orderId', orderId);
    params.set('status', status);
    return `${webOrigin}/checkout/callback?${params.toString()}`;
  }

  async adminList(query: {
    page: number;
    pageSize: number;
    search?: string;
    status?: string;
    provider?: string;
    dateFrom?: string;
    dateTo?: string;
  }): Promise<Paginated<AdminPaymentDto>> {
    const where: Prisma.PaymentWhereInput = {
      ...(query.status ? { status: query.status as PaymentStatus } : {}),
      ...(query.provider ? { provider: query.provider as PaymentProviderName } : {}),
      ...(query.dateFrom || query.dateTo
        ? {
            createdAt: {
              ...(query.dateFrom ? { gte: colomboDayRange(query.dateFrom).start } : {}),
              ...(query.dateTo ? { lte: colomboDayRange(query.dateTo).end } : {}),
            },
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              { providerRef: { contains: query.search, mode: 'insensitive' } },
              { booking: { reference: { contains: query.search, mode: 'insensitive' } } },
              { booking: { contactEmail: { contains: query.search, mode: 'insensitive' } } },
              { user: { email: { contains: query.search, mode: 'insensitive' } } },
              { user: { fullName: { contains: query.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const include = {
      transactions: { orderBy: { createdAt: 'desc' as const } },
      booking: {
        select: {
          reference: true,
          status: true,
          contactEmail: true,
          passengers: { select: { fullName: true, email: true }, take: 1 },
          schedule: { select: { route: { select: { origin: true, destination: true } } } },
        },
      },
      user: { select: { fullName: true, email: true } },
    } satisfies Prisma.PaymentInclude;
    const [rows, total] = await Promise.all([
      this.prisma.payment.findMany({ where, include, orderBy: { createdAt: 'desc' }, ...pageArgs(query.page, query.pageSize) }),
      this.prisma.payment.count({ where }),
    ]);
    return {
      items: rows.map((row) => ({
        ...toPaymentDto(row as unknown as PaymentWithTxn),
        bookingReference: row.booking.reference,
        bookingStatus: row.booking.status,
        userName: row.user?.fullName ?? row.booking.passengers[0]?.fullName ?? 'Guest',
        userEmail: row.user?.email ?? row.booking.passengers[0]?.email ?? row.booking.contactEmail,
        scheduleRoute: `${row.booking.schedule.route.origin} → ${row.booking.schedule.route.destination}`,
      })),
      meta: buildPaginationMeta(query.page, query.pageSize, total),
    };
  }

  async adminRefund(
    paymentId: string,
    reasonInput: string | undefined,
    actor: Actor,
    meta: RequestMeta,
  ): Promise<{ message: string; bookingId: string; paymentStatus: string | null; amount: number }> {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { booking: { include: { schedule: true, passengers: true } }, transactions: { orderBy: { createdAt: 'desc' } } },
    });
    if (!payment) throw AppError.notFound('Payment');
    const reason = reasonInput?.trim() || 'Refunded by administrator';

    if (payment.status === 'REFUND_PENDING') {
      await this.markRefundSettled(paymentId, actor, meta);
      return { message: 'Pending refund marked as settled', bookingId: payment.bookingId, paymentStatus: 'REFUNDED', amount: toNumber(payment.amount) };
    }
    if (payment.status !== 'SUCCESS') {
      throw new AppError('PAYMENT_NOT_REFUNDABLE', `Only successful or pending-refund payments can be refunded (current status: ${payment.status.toLowerCase()})`, 409);
    }

    const now = new Date();
    const canCancelBooking =
      payment.booking.status === 'CONFIRMED' &&
      payment.booking.schedule.status === 'SCHEDULED' &&
      payment.booking.schedule.departAt.getTime() > now.getTime();
    if (canCancelBooking) {
      await this.bookings.cancelBooking(payment.bookingId, { id: actor.id, role: actor.role }, reason, meta);
      const fresh = await this.prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
      return {
        message:
          fresh.status === 'REFUNDED'
            ? 'Booking cancelled and refund processed'
            : 'Booking cancelled and refund initiated (pending settlement with provider)',
        bookingId: payment.bookingId,
        paymentStatus: fresh.status,
        amount: toNumber(fresh.refundedAmount) > 0 ? toNumber(fresh.refundedAmount) : toNumber(payment.amount),
      };
    }

    const outcome = await this.prisma.$transaction(async (tx) => {
      const fresh = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
      if (fresh.status !== 'SUCCESS') {
        throw new AppError('PAYMENT_NOT_REFUNDABLE', `Payment status changed to ${fresh.status.toLowerCase()}`, 409);
      }
      const refund = await refundPaymentInTransaction(tx, fresh, `REF-ADMIN-${payment.booking.reference}`, { reason, adminId: actor.id });
      if (payment.booking.status === 'PENDING') {
        await tx.booking.update({
          where: { id: payment.bookingId },
          data: { status: 'CANCELLED', cancelledAt: now, cancellationReason: reason, refundAmount: refund.expectedRefund, expiresAt: null },
        });
        const passengerSeats = await tx.bookingPassenger.findMany({
          where: { bookingId: payment.bookingId },
          select: { scheduleSeatId: true },
        });
        const seatRowIds = passengerSeats.map((p) => p.scheduleSeatId);
        await tx.bookingPassenger.updateMany({ where: { bookingId: payment.bookingId }, data: { activeSeatKey: null } });
        await tx.seatHold.updateMany({
          where: { scheduleSeatId: { in: seatRowIds }, status: 'ACTIVE' },
          data: { status: 'RELEASED', releasedAt: now },
        });
        await tx.scheduleSeat.updateMany({
          where: {
            id: { in: seatRowIds },
            status: { in: ['HELD', 'BOOKED'] },
            bookingPassengers: { none: { activeSeatKey: { not: null } } },
          },
          data: { status: 'AVAILABLE', holdExpiresAt: null },
        });
        if (payment.booking.promoCode) {
          await tx.promoCode.updateMany({
            where: { code: payment.booking.promoCode, usedCount: { gt: 0 } },
            data: { usedCount: { decrement: 1 } },
          });
        }
      }
      await this.audit.record(
        {
          userId: actor.id ?? null,
          action: 'payment.refund',
          entity: 'Payment',
          entityId: paymentId,
          metadata: { bookingId: payment.bookingId, reference: payment.booking.reference, reason, ...refund },
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
        tx,
      );
      return refund;
    });

    const webOrigin = (process.env.WEB_ORIGIN ?? 'http://localhost:3000').replace(/\/$/, '');
    const refundMessage =
      outcome.finalStatus === 'REFUNDED'
        ? `A refund of LKR ${outcome.expectedRefund.toLocaleString()} for booking ${payment.booking.reference} has been processed to your original payment method.`
        : `A refund of LKR ${outcome.expectedRefund.toLocaleString()} for booking ${payment.booking.reference} has been initiated and is pending settlement with the payment provider.`;
    if (payment.userId) {
      await this.notifications
        .create({
          userId: payment.userId,
          type: 'REFUND_PROCESSED',
          title: outcome.finalStatus === 'REFUNDED' ? 'Refund processed' : 'Refund initiated',
          message: refundMessage,
          data: { bookingId: payment.bookingId, reference: payment.booking.reference, amount: outcome.expectedRefund, refundStatus: outcome.finalStatus, reason },
          emailCta: { label: 'View booking', url: `${webOrigin}/my-bookings/${payment.bookingId}` },
        })
        .catch(() => undefined);
      this.realtime.emitBookingUpdate(payment.userId, { paymentId, bookingId: payment.bookingId, paymentStatus: outcome.finalStatus });
    } else {
      await this.notifications
        .sendGuest({
          email: guestContactEmail(payment.booking),
          phone: guestContactPhone(payment.booking),
          title: outcome.finalStatus === 'REFUNDED' ? 'Refund processed' : 'Refund initiated',
          message: refundMessage,
          emailCta: { label: 'Find my booking', url: `${webOrigin}/find-booking?reference=${encodeURIComponent(payment.booking.reference)}` },
        })
        .catch(() => undefined);
    }
    return {
      message: outcome.finalStatus === 'REFUNDED' ? 'Refund processed' : 'Refund initiated (pending provider settlement)',
      bookingId: payment.bookingId,
      paymentStatus: outcome.finalStatus,
      amount: outcome.expectedRefund,
    };
  }

  async markRefundSettled(paymentId: string, actor: Actor, meta: RequestMeta): Promise<void> {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { booking: { include: { schedule: { include: { route: true } }, passengers: true } } },
    });
    if (!payment) throw AppError.notFound('Payment');
    if (payment.status === 'REFUNDED') return;
    if (payment.status !== 'REFUND_PENDING') {
      throw new AppError('PAYMENT_NOT_REFUND_PENDING', 'Only payments with a pending refund can be marked as settled', 409);
    }
    const amount = toNumber(payment.amount);
    await this.prisma.$transaction(async (tx) => {
      const claim = await tx.payment.updateMany({
        where: { id: paymentId, status: 'REFUND_PENDING' },
        data: { status: 'REFUNDED', refundedAmount: amount, failureReason: null },
      });
      if (claim.count === 0) return;
      const pending = await tx.paymentTransaction.findFirst({ where: { paymentId, type: 'REFUND', status: 'PENDING' }, orderBy: { createdAt: 'desc' } });
      if (pending) {
        await tx.paymentTransaction.update({ where: { id: pending.id }, data: { status: 'SUCCESS' } });
      } else {
        await tx.paymentTransaction.create({
          data: { paymentId, type: 'REFUND', status: 'SUCCESS', amount, reference: `REF-SETTLE-${payment.booking.reference}`, payload: { settledBy: actor.id } },
        });
      }
      await this.audit.record(
        {
          userId: actor.id ?? null,
          action: 'payment.refund_settled',
          entity: 'Payment',
          entityId: paymentId,
          metadata: { bookingId: payment.bookingId, amount },
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
        tx,
      );
    });
    const webOrigin = (process.env.WEB_ORIGIN ?? 'http://localhost:3000').replace(/\/$/, '');
    const message = `Your refund of LKR ${amount.toLocaleString()} for booking ${payment.booking.reference} has been settled to your original payment method.`;
    if (payment.userId) {
      await this.notifications
        .create({
          userId: payment.userId,
          type: 'REFUND_PROCESSED',
          title: 'Refund processed',
          message,
          data: { bookingId: payment.bookingId, reference: payment.booking.reference, amount },
          emailCta: { label: 'View booking', url: `${webOrigin}/my-bookings/${payment.bookingId}` },
        })
        .catch(() => undefined);
    } else {
      await this.notifications
        .sendGuest({
          email: guestContactEmail(payment.booking),
          phone: guestContactPhone(payment.booking),
          title: 'Refund processed',
          message,
          emailCta: { label: 'Find my booking', url: `${webOrigin}/find-booking?reference=${encodeURIComponent(payment.booking.reference)}` },
        })
        .catch(() => undefined);
    }
  }
}
