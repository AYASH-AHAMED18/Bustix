import type { Prisma } from '@prisma/client';
import type {
  BookingDto,
  BookingPassengerDto,
  PaymentDto,
  PaymentTransactionDto,
  TicketDto,
} from '@bustix/shared-types';
import { toNumber } from '../../common/money.util';
import { toScheduleDto, type ScheduleWithDetails } from '../schedules/schedules.mapper';

export const bookingInclude = {
  schedule: {
    include: {
      bus: { include: { amenities: true } },
      route: { include: { stops: { orderBy: { sequence: 'asc' as const } } } },
    },
  },
  passengers: { orderBy: { seatNumber: 'asc' as const }, include: { scheduleSeat: { select: { seatId: true } } } },
  payment: { include: { transactions: { orderBy: { createdAt: 'desc' as const } } } },
  ticket: true,
  user: { select: { id: true, email: true, fullName: true } },
} satisfies Prisma.BookingInclude;

export type BookingWithRelations = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

export function toPaymentTransactionDto(t: {
  id: string;
  paymentId: string;
  type: string;
  status: string;
  amount: Prisma.Decimal;
  providerTxnId: string | null;
  reference: string | null;
  createdAt: Date;
}): PaymentTransactionDto {
  return {
    id: t.id,
    paymentId: t.paymentId,
    type: t.type,
    status: t.status,
    amount: toNumber(t.amount),
    providerTxnId: t.providerTxnId,
    reference: t.reference,
    createdAt: t.createdAt.toISOString(),
  };
}

export function toPaymentDto(payment: NonNullable<BookingWithRelations['payment']>): PaymentDto {
  return {
    id: payment.id,
    bookingId: payment.bookingId,
    userId: payment.userId,
    provider: payment.provider,
    amount: toNumber(payment.amount),
    currency: payment.currency,
    status: payment.status,
    providerRef: payment.providerRef,
    checkoutUrl: payment.checkoutUrl,
    failureReason: payment.failureReason,
    paidAt: payment.paidAt ? payment.paidAt.toISOString() : null,
    refundedAmount: toNumber(payment.refundedAmount),
    createdAt: payment.createdAt.toISOString(),
    transactions: payment.transactions.map(toPaymentTransactionDto),
  };
}

export function toTicketDto(ticket: { id: string; bookingId: string; ticketNumber: string; verificationCode: string; issuedAt: Date }): TicketDto {
  return {
    id: ticket.id,
    bookingId: ticket.bookingId,
    ticketNumber: ticket.ticketNumber,
    verificationCode: ticket.verificationCode,
    issuedAt: ticket.issuedAt.toISOString(),
  };
}

export function toBookingPassengerDto(p: BookingWithRelations['passengers'][number]): BookingPassengerDto {
  return {
    id: p.id,
    fullName: p.fullName,
    email: p.email,
    phone: p.phone,
    gender: p.gender,
    nicPassport: p.nicPassport,
    seatNumber: p.seatNumber,
    scheduleSeatId: p.scheduleSeatId,
    seatId: p.scheduleSeat?.seatId ?? '',
    price: toNumber(p.price),
    seatCategory: p.seatCategory,
  };
}

export function toBookingDto(booking: BookingWithRelations): BookingDto {
  return {
    id: booking.id,
    reference: booking.reference,
    userId: booking.userId,
    scheduleId: booking.scheduleId,
    status: booking.status,
    seatsCount: booking.seatsCount,
    subtotal: toNumber(booking.subtotal),
    discountAmount: toNumber(booking.discountAmount),
    surchargeAmount: toNumber(booking.surchargeAmount),
    promoDiscount: toNumber(booking.promoDiscount),
    promoCode: booking.promoCode,
    bookingFee: toNumber(booking.bookingFee),
    totalAmount: toNumber(booking.totalAmount),
    currency: booking.currency,
    contactEmail: booking.contactEmail,
    contactPhone: booking.contactPhone,
    expiresAt: booking.expiresAt ? booking.expiresAt.toISOString() : null,
    confirmedAt: booking.confirmedAt ? booking.confirmedAt.toISOString() : null,
    cancelledAt: booking.cancelledAt ? booking.cancelledAt.toISOString() : null,
    cancellationReason: booking.cancellationReason,
    refundAmount: toNumber(booking.refundAmount),
    createdAt: booking.createdAt.toISOString(),
    schedule: booking.schedule ? toScheduleDto(booking.schedule as ScheduleWithDetails) : undefined,
    passengers: booking.passengers.map(toBookingPassengerDto),
    payment: booking.payment ? toPaymentDto(booking.payment) : null,
    ticket: booking.ticket ? toTicketDto(booking.ticket) : null,
    user: booking.user ?? undefined,
  };
}
