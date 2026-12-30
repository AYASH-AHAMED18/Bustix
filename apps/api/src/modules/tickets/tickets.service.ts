import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import type { TicketDto, TicketVerificationDto } from '@bustix/shared-types';
import { BRAND, TICKET_QR_PREFIX } from '@bustix/shared-config';
import { PrismaService } from '../../database/prisma.service';
import { AppError } from '../../common/http';
import { diffMinutes, formatColomboDateTime, formatDuration } from '../../common/time.util';
import { toNumber } from '../../common/money.util';
import type { Actor } from '../bookings/bookings.service';
import { canAccessBooking } from '../../common/guest.util';
import { bookingInclude, toBookingDto } from '../bookings/bookings.mapper';

const ticketBookingInclude = {
  ...bookingInclude,
  ticket: true,
} as const;

@Injectable()
export class TicketsService {
  constructor(private readonly prisma: PrismaService) {}

  private isStaff(actor: Actor): boolean {
    return actor.role !== 'CUSTOMER';
  }

  private qrPayload(ticket: { verificationCode: string; ticketNumber: string }): string {
    return `${TICKET_QR_PREFIX}|${ticket.verificationCode}|${ticket.ticketNumber}`;
  }

  private async loadBookingForTicket(bookingId: string, actor: Actor) {
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: ticketBookingInclude });
    if (!booking) throw AppError.notFound('Booking');
    if (!canAccessBooking(booking, actor)) throw AppError.notFound('Booking');
    if (booking.status !== 'CONFIRMED' || !booking.ticket) {
      throw new AppError('TICKET_NOT_AVAILABLE', 'Tickets are issued only after payment is confirmed', 409);
    }
    return booking;
  }

  async getTicketForBooking(bookingId: string, actor: Actor): Promise<TicketDto> {
    const booking = await this.loadBookingForTicket(bookingId, actor);
    const ticket = booking.ticket!;
    const qrDataUrl = await QRCode.toDataURL(this.qrPayload(ticket), {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 320,
      color: { dark: BRAND.ink, light: '#FFFFFF' },
    });
    return {
      id: ticket.id,
      bookingId: ticket.bookingId,
      ticketNumber: ticket.ticketNumber,
      verificationCode: ticket.verificationCode,
      issuedAt: ticket.issuedAt.toISOString(),
      qrDataUrl,
    };
  }

  async getTicketPdf(bookingId: string, actor: Actor): Promise<{ buffer: Buffer; filename: string }> {
    const booking = await this.loadBookingForTicket(bookingId, actor);
    const dto = toBookingDto(booking);
    const ticket = booking.ticket!;
    const qrPayload = this.qrPayload(ticket);
    const qrBuffer = await QRCode.toBuffer(qrPayload, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 320,
      color: { dark: BRAND.ink, light: '#FFFFFF' },
    });
    const buffer = await this.renderPdf(dto, { ticketNumber: ticket.ticketNumber, issuedAt: ticket.issuedAt, verificationCode: ticket.verificationCode }, qrBuffer);
    return { buffer, filename: `bustix-ticket-${booking.reference}.pdf` };
  }

  private renderPdf(
    booking: ReturnType<typeof toBookingDto>,
    ticket: { ticketNumber: string; issuedAt: Date; verificationCode: string },
    qrBuffer: Buffer,
  ): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 0, info: { Title: `Bustix e-Ticket ${booking.reference}`, Author: 'Bustix' } });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const pageW = doc.page.width;
      const schedule = booking.schedule;
      const route = schedule?.route;
      const bus = schedule?.bus;
      const margin = 42;
      if (!schedule || !route || !bus) {
        reject(new Error('Booking schedule details are unavailable'));
        return;
      }
      const departAt = new Date(schedule.departAt);
      const arriveAt = new Date(schedule.arriveAt);
      const durationMinutes = schedule.durationMinutes ?? diffMinutes(departAt, arriveAt);

      // Header band
      doc.rect(0, 0, pageW, 112).fill(BRAND.purpleDeep);
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(26).text('Bustix', margin, 34);
      doc.font('Helvetica').fontSize(10).fillColor('#D9CCE8').text('Premium intercity bus travel across Sri Lanka', margin, 68);
      doc.font('Helvetica-Bold').fontSize(11).fillColor('#FFFFFF').text('E-TICKET / BOARDING PASS', margin, 36, { width: pageW - margin * 2, align: 'right' });
      doc.font('Helvetica').fontSize(9).fillColor('#D9CCE8').text(`Ticket ${ticket.ticketNumber}`, margin, 54, { width: pageW - margin * 2, align: 'right' });
      doc.text(`Booking ${booking.reference}`, margin, 68, { width: pageW - margin * 2, align: 'right' });

      // Journey summary card
      let y = 138;
      doc.roundedRect(margin, y, pageW - margin * 2, 132, 12).fill('#FAF9FC').strokeColor('#E5DCEC').lineWidth(1).stroke();
      doc.fillColor(BRAND.ink).font('Helvetica-Bold').fontSize(18).text(route.origin, margin + 22, y + 20, { width: 220 });
      doc.font('Helvetica').fontSize(9).fillColor(BRAND.inkSecondary).text('BOARDING', margin + 22, y + 44);
      doc.font('Helvetica-Bold').fontSize(11).fillColor(BRAND.ink).text(formatColomboDateTime(departAt), margin + 22, y + 58, { width: 220 });

      doc.font('Helvetica-Bold').fontSize(14).fillColor(BRAND.purple).text('→', margin + 236, y + 32, { width: 50, align: 'center' });
      doc.font('Helvetica').fontSize(8).fillColor(BRAND.inkSecondary).text(formatDuration(durationMinutes), margin + 226, y + 52, { width: 70, align: 'center' });

      doc.font('Helvetica-Bold').fontSize(18).fillColor(BRAND.ink).text(route.destination, margin + 300, y + 20, { width: pageW - margin * 2 - 322 });
      doc.font('Helvetica').fontSize(9).fillColor(BRAND.inkSecondary).text('ARRIVAL (EST.)', margin + 300, y + 44);
      doc.font('Helvetica-Bold').fontSize(11).fillColor(BRAND.ink).text(formatColomboDateTime(arriveAt), margin + 300, y + 58, { width: pageW - margin * 2 - 322 });

      doc.moveTo(margin + 22, y + 92).lineTo(pageW - margin - 22, y + 92).strokeColor('#E5DCEC').lineWidth(1).stroke();
      doc.font('Helvetica').fontSize(9).fillColor(BRAND.inkSecondary).text(
        `${route.name}  ·  ${bus.name} (${bus.registrationNumber})  ·  ${bus.busType.replace(/_/g, ' ')}`,
        margin + 22,
        y + 102,
        { width: pageW - margin * 2 - 44 },
      );

      // Passengers table
      y += 158;
      doc.font('Helvetica-Bold').fontSize(12).fillColor(BRAND.ink).text('Passengers & seats', margin, y);
      y += 22;
      doc.roundedRect(margin, y, pageW - margin * 2, 22, 4).fill(BRAND.purpleSoft);
      doc.font('Helvetica-Bold').fontSize(8).fillColor(BRAND.purpleDeep);
      doc.text('SEAT', margin + 12, y + 7, { width: 60 });
      doc.text('PASSENGER', margin + 78, y + 7, { width: 200 });
      doc.text('CATEGORY', margin + 290, y + 7, { width: 100 });
      doc.text('FARE (LKR)', pageW - margin - 92, y + 7, { width: 80, align: 'right' });
      y += 26;
      for (const p of booking.passengers) {
        doc.font('Helvetica-Bold').fontSize(10).fillColor(BRAND.purpleDeep).text(p.seatNumber, margin + 12, y + 2, { width: 60 });
        doc.font('Helvetica').fontSize(10).fillColor(BRAND.ink).text(p.fullName, margin + 78, y + 2, { width: 205, ellipsis: true });
        doc.font('Helvetica').fontSize(9).fillColor(BRAND.inkSecondary).text(p.seatCategory, margin + 290, y + 3, { width: 100 });
        doc.font('Helvetica').fontSize(10).fillColor(BRAND.ink).text(p.price.toLocaleString('en-LK', { minimumFractionDigits: 2 }), pageW - margin - 112, y + 2, { width: 100, align: 'right' });
        y += 20;
      }

      // Payment summary
      y += 10;
      doc.moveTo(margin, y).lineTo(pageW - margin, y).strokeColor('#E5DCEC').lineWidth(1).stroke();
      y += 12;
      const rows: [string, string][] = [
        ['Subtotal', `LKR ${booking.subtotal.toLocaleString()}`],
        ...(booking.discountAmount > 0 ? ([['Fare discount', `- LKR ${booking.discountAmount.toLocaleString()}`]] as [string, string][]) : []),
        ...(booking.surchargeAmount > 0 ? ([['Holiday surcharge', `+ LKR ${booking.surchargeAmount.toLocaleString()}`]] as [string, string][]) : []),
        ...(booking.promoDiscount > 0 ? ([[`Promo${booking.promoCode ? ` (${booking.promoCode})` : ''}`, `- LKR ${booking.promoDiscount.toLocaleString()}`]] as [string, string][]) : []),
        ['Booking fee', `LKR ${booking.bookingFee.toLocaleString()}`],
      ];
      doc.font('Helvetica').fontSize(9);
      for (const [label, value] of rows) {
        doc.fillColor(BRAND.inkSecondary).text(label, margin, y);
        doc.fillColor(BRAND.ink).text(value, pageW - margin - 160, y, { width: 160, align: 'right' });
        y += 15;
      }
      doc.font('Helvetica-Bold').fontSize(12).fillColor(BRAND.purpleDeep);
      doc.text('Total paid', margin, y + 4);
      doc.text(`LKR ${booking.totalAmount.toLocaleString()}`, pageW - margin - 180, y + 4, { width: 180, align: 'right' });
      y += 34;

      // QR + verification panel
      const qrSize = 118;
      const panelH = 148;
      doc.roundedRect(margin, y, pageW - margin * 2, panelH, 12).fill('#FFFFFF').strokeColor('#E5DCEC').lineWidth(1).stroke();
      doc.image(qrBuffer, margin + 18, y + 15, { width: qrSize, height: qrSize });
      const textX = margin + qrSize + 38;
      doc.font('Helvetica-Bold').fontSize(11).fillColor(BRAND.ink).text('Scan at boarding', textX, y + 20);
      doc.font('Helvetica').fontSize(9).fillColor(BRAND.inkSecondary).text(
        'Present this QR code (printed or on your phone) together with your NIC / passport. Each seat is individually listed above and checked by the conductor.',
        textX,
        y + 38,
        { width: pageW - margin * 2 - qrSize - 58, lineGap: 2 },
      );
      doc.font('Helvetica-Bold').fontSize(9).fillColor(BRAND.purpleDeep).text(`Verification code: ${ticket.verificationCode}`, textX, y + 96, {
        width: pageW - margin * 2 - qrSize - 58,
      });
      doc.font('Helvetica').fontSize(8).fillColor(BRAND.inkMuted).text(
        `Issued ${formatColomboDateTime(ticket.issuedAt)}  ·  Payment: ${booking.payment?.status ?? 'SUCCESS'}`,
        textX,
        y + 112,
        { width: pageW - margin * 2 - qrSize - 58 },
      );

      // Footer
      doc.font('Helvetica').fontSize(8).fillColor(BRAND.inkMuted).text(
        'Arrive at the boarding point at least 30 minutes before departure. This e-ticket is non-transferable. Refunds are processed to the original payment method. For support, contact support@bustix.lk.',
        margin,
        doc.page.height - 52,
        { width: pageW - margin * 2, lineGap: 2 },
      );
      doc.end();
    });
  }

  /**
   * Staff verification endpoint. Accepts a raw verification code, a full QR
   * payload ("BUSTIX-TKT-V1|<code>|<ticketNumber>") or a ticket number.
   */
  async verify(rawCode: string, actor: Actor): Promise<TicketVerificationDto> {
    if (!this.isStaff(actor)) throw new AppError('FORBIDDEN', 'Only staff can verify tickets', 403);
    const trimmed = rawCode.trim();
    let code = trimmed;
    let ticketNumberFromQr: string | null = null;
    if (trimmed.startsWith(`${TICKET_QR_PREFIX}|`)) {
      const parts = trimmed.split('|');
      code = parts[1] ?? '';
      ticketNumberFromQr = parts[2] ?? null;
    }
    const ticket = await this.prisma.ticket.findFirst({
      where: {
        OR: [
          { verificationCode: code },
          { ticketNumber: trimmed },
          ...(ticketNumberFromQr ? [{ ticketNumber: ticketNumberFromQr }] : []),
        ],
      },
      include: {
        booking: {
          include: {
            passengers: { orderBy: { seatNumber: 'asc' } },
            payment: true,
            schedule: { include: { route: true, bus: true } },
            user: { select: { fullName: true, email: true } },
          },
        },
      },
    });
    const verifiedAt = new Date().toISOString();
    if (!ticket) {
      throw new AppError('TICKET_NOT_FOUND', 'No ticket matches this code', 404, { valid: false });
    }
    const booking = ticket.booking;
    const schedule = booking.schedule;
    const bus = schedule.bus;
    const route = schedule.route;
    let reason: string | undefined;
    if (ticket.status !== 'ACTIVE') reason = 'This ticket has been voided';
    else if (booking.status !== 'CONFIRMED') reason = `Booking is ${booking.status.toLowerCase()}, not confirmed`;
    else if (booking.payment && booking.payment.status === 'REFUNDED') reason = 'Payment was refunded';
    else if (booking.payment && booking.payment.status === 'REFUND_PENDING') reason = 'Refund is pending for this booking';
    else if (schedule.status === 'CANCELLED') reason = 'The schedule was cancelled';
    else if (!booking.payment || booking.payment.status !== 'SUCCESS') reason = 'Payment has not been completed';
    return {
      valid: !reason,
      reason,
      ticketNumber: ticket.ticketNumber,
      bookingReference: booking.reference,
      bookingStatus: booking.status,
      passengerNames: booking.passengers.map((p) => p.fullName),
      seatNumbers: booking.passengers.map((p) => p.seatNumber),
      busName: bus.name,
      registrationNumber: bus.registrationNumber,
      routeName: route.name,
      origin: route.origin,
      destination: route.destination,
      departAt: schedule.departAt.toISOString(),
      totalAmount: toNumber(booking.totalAmount),
      paymentStatus: booking.payment?.status ?? 'PENDING',
      verifiedAt,
    };
  }
}
