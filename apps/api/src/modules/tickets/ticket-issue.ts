import type { Prisma, Ticket } from '@prisma/client';
import { randomCode, randomToken } from '../../common/crypto.util';
import { toColomboDate } from '../../common/time.util';

/**
 * Issues (or returns the existing) ticket for a paid booking inside the
 * confirmation transaction. Ticket numbers use a Colombo-date prefix plus
 * random suffix, and verification codes are long random tokens looked up by
 * staff verification endpoints.
 */
export async function issueTicketForBooking(tx: Prisma.TransactionClient, bookingId: string, now: Date = new Date()): Promise<Ticket> {
  const existing = await tx.ticket.findUnique({ where: { bookingId } });
  if (existing) return existing;
  const prefix = toColomboDate(now).replace(/-/g, '');
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const ticketNumber = `TKT-${prefix}-${randomCode(6)}`;
    const verificationCode = randomToken(18);
    const exists = await tx.ticket.findFirst({
      where: { OR: [{ ticketNumber }, { verificationCode }] },
      select: { id: true },
    });
    if (exists) continue;
    return tx.ticket.create({
      data: {
        bookingId,
        ticketNumber,
        verificationCode,
        issuedAt: now,
      },
    });
  }
  throw new Error('Could not allocate a unique ticket number');
}
