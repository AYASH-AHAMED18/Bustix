import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../../common/http';
import { formatColomboDateTime } from '../../common/time.util';
import { toNumber } from '../../common/money.util';
import type { RequestMeta } from '../../common/request-meta';
import { refundPaymentInTransaction } from '../../common/refund.util';
import { guestContactEmail, guestContactPhone } from '../../common/guest.util';

export interface CancelScheduleOptions {
  reason?: string;
  actorId?: string | null;
  notify?: boolean;
  meta?: RequestMeta;
}

export interface CancelScheduleResult {
  scheduleId: string;
  cancelledBookings: number;
  expiredBookings: number;
  refundedAmount: number;
  affectedUserIds: string[];
}

@Injectable()
export class ScheduleCancellationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
    private readonly audit: AuditService,
  ) {}

  async cancelSchedule(scheduleId: string, options: CancelScheduleOptions = {}): Promise<CancelScheduleResult> {
    const reason = options.reason?.trim() || 'Schedule cancelled by operator';
    const result = await this.prisma.$transaction(async (tx) => {
      const schedule = await tx.schedule.findUnique({
        where: { id: scheduleId },
        include: {
          bus: true,
          route: true,
          scheduleSeats: { include: { seat: { select: { seatNumber: true } } } },
          bookings: {
            include: { payment: true, passengers: { select: { id: true, email: true, phone: true } } },
          },
        },
      });
      if (!schedule) throw AppError.notFound('Schedule');
      if (schedule.status === 'CANCELLED') {
        return {
          scheduleId,
          alreadyCancelled: true,
          cancelledBookings: 0,
          expiredBookings: 0,
          refundedAmount: 0,
          affected: [] as { userId: string | null; reference: string; status: string; refund: number; email: string | null; phone: string | null }[],
          seats: [] as { scheduleSeatId: string; seatId: string; seatNumber: string }[],
          scheduleLabel: '',
        };
      }
      if (schedule.status === 'COMPLETED') {
        throw new AppError('SCHEDULE_COMPLETED', 'Completed schedules cannot be cancelled', 400);
      }

      const claimed = await tx.schedule.updateMany({
        where: { id: scheduleId, status: 'SCHEDULED' },
        data: { status: 'CANCELLED', notes: schedule.notes ? `${schedule.notes}\nCancelled: ${reason}` : `Cancelled: ${reason}` },
      });
      if (claimed.count === 0) {
        throw AppError.conflict('SCHEDULE_CANCELLATION_CONFLICT', 'Schedule status changed while cancelling. Please retry.');
      }

      const affected: { userId: string | null; reference: string; status: string; refund: number; email: string | null; phone: string | null }[] = [];
      let cancelledBookings = 0;
      let expiredBookings = 0;
      let refundedAmount = 0;
      const promoDecrements: string[] = [];

      for (const booking of schedule.bookings) {
        if (booking.status !== 'PENDING' && booking.status !== 'CONFIRMED') continue;
        const wasConfirmed = booking.status === 'CONFIRMED';
        const payment = booking.payment;
        let refund = 0;

        if (payment) {
          const outcome = await refundPaymentInTransaction(tx, payment, `REF-SCHED-${scheduleId.slice(-6).toUpperCase()}-${booking.reference}`, {
            reason: 'schedule_cancelled',
            scheduleId,
          });
          refund = outcome.expectedRefund;
          refundedAmount += outcome.settledRefund;
        } else {
          refund = wasConfirmed ? toNumber(booking.totalAmount) : 0;
        }
        if (!payment && wasConfirmed) refundedAmount += refund;

        await tx.booking.update({
          where: { id: booking.id },
          data: {
            status: wasConfirmed ? 'CANCELLED' : 'EXPIRED',
            cancelledAt: new Date(),
            cancellationReason: `Schedule cancelled: ${reason}`,
            refundAmount: refund,
          },
        });
        await tx.bookingPassenger.updateMany({ where: { bookingId: booking.id }, data: { activeSeatKey: null } });
        if (wasConfirmed) cancelledBookings += 1;
        else expiredBookings += 1;
        if (booking.promoCode) promoDecrements.push(booking.promoCode);
        affected.push({
          userId: booking.userId,
          reference: booking.reference,
          status: wasConfirmed ? 'CANCELLED' : 'EXPIRED',
          refund,
          email: booking.userId ? null : guestContactEmail(booking),
          phone: booking.userId ? null : guestContactPhone(booking),
        });
      }

      for (const code of promoDecrements) {
        await tx.promoCode.updateMany({
          where: { code, usedCount: { gt: 0 } },
          data: { usedCount: { decrement: 1 } },
        });
      }

      await tx.seatHold.updateMany({
        where: { status: 'ACTIVE', scheduleSeat: { scheduleId } },
        data: { status: 'RELEASED', releasedAt: new Date() },
      });
      await tx.scheduleSeat.updateMany({
        where: { scheduleId },
        data: { status: 'AVAILABLE', holdExpiresAt: null },
      });

      if (options.actorId) {
        await this.audit.record(
          {
            userId: options.actorId,
            action: 'schedule.cancel',
            entity: 'Schedule',
            entityId: scheduleId,
            metadata: { reason, cancelledBookings, expiredBookings, refundedAmount },
            ip: options.meta?.ip,
            userAgent: options.meta?.userAgent,
          },
          tx,
        );
      }

      return {
        scheduleId,
        alreadyCancelled: false,
        cancelledBookings,
        expiredBookings,
        refundedAmount,
        affected,
        seats: schedule.scheduleSeats.map((s) => ({ scheduleSeatId: s.id, seatId: s.seatId, seatNumber: s.seat.seatNumber })),
        scheduleLabel: `${schedule.route.origin} → ${schedule.route.destination} · ${formatColomboDateTime(schedule.departAt)}`,
      };
    });

    if (!result.alreadyCancelled) {
      try {
        this.realtime.emitSeatUpdate(scheduleId, {
          action: 'RELEASED',
          seats: result.seats.map((s) => ({ ...s, status: 'AVAILABLE' as const })),
          expiresAt: null,
          reason: 'SCHEDULE_CANCELLED',
        });
      } catch {
        // best effort
      }

      if (options.notify !== false && result.affected.length > 0) {
        const webOrigin = (process.env.WEB_ORIGIN ?? 'http://localhost:3000').replace(/\/$/, '');
        const byUser = new Map<string, { references: string[]; refund: number }>();
        for (const a of result.affected) {
          if (!a.userId) continue;
          const entry = byUser.get(a.userId) ?? { references: [], refund: 0 };
          entry.references.push(a.reference);
          entry.refund += a.refund;
          byUser.set(a.userId, entry);
        }
        for (const [userId, info] of byUser.entries()) {
          const refundLine = info.refund > 0 ? ` A refund of LKR ${info.refund.toLocaleString()} has been initiated to your original payment method.` : '';
          await this.notifications.create({
            userId,
            type: 'SCHEDULE_CANCELLED',
            title: 'Your schedule has been cancelled',
            message: `The ${result.scheduleLabel} service has been cancelled (${reason}). Booking ${info.references.join(', ')} is no longer valid.${refundLine}`,
            data: { scheduleId, bookingReferences: info.references },
          });
          this.realtime.emitBookingUpdate(userId, { scheduleId, type: 'SCHEDULE_CANCELLED', bookingReferences: info.references });
        }
        for (const a of result.affected) {
          if (a.userId) continue;
          const refundLine = a.refund > 0 ? ` A refund of LKR ${a.refund.toLocaleString()} has been initiated to your original payment method.` : '';
          await this.notifications
            .sendGuest({
              email: a.email,
              phone: a.phone,
              title: 'Your schedule has been cancelled',
              message: `The ${result.scheduleLabel} service has been cancelled (${reason}). Booking ${a.reference} is no longer valid.${refundLine}`,
              emailCta: {
                label: 'Find my booking',
                url: `${webOrigin}/find-booking?reference=${encodeURIComponent(a.reference)}`,
              },
            })
            .catch(() => undefined);
        }
      }
    }

    return {
      scheduleId,
      cancelledBookings: result.cancelledBookings,
      expiredBookings: result.expiredBookings,
      refundedAmount: result.refundedAmount,
      affectedUserIds: Array.from(
        new Set(result.affected.map((a) => a.userId).filter((id): id is string => Boolean(id))),
      ),
    };
  }
}
