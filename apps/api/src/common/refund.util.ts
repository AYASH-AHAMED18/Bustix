import type { Prisma } from '@prisma/client';

export interface RefundOutcome {
  expectedRefund: number;
  settledRefund: number;
  finalStatus: 'REFUNDED' | 'REFUND_PENDING' | null;
}

/**
 * Refund architecture shared by booking cancellation, schedule cancellation
 * and admin refunds.
 *
 * Sandbox payments settle instantly. PayHere refunds are recorded as
 * REFUND_PENDING because live refunds must be completed through the PayHere
 * merchant portal or refund API with merchant credentials (see
 * docs/setup-guide.md). No card data is ever stored.
 */
export async function refundPaymentInTransaction(
  tx: Prisma.TransactionClient,
  payment: { id: string; provider: string; amount: Prisma.Decimal | number; status: string; refundedAmount?: Prisma.Decimal | number },
  reference: string,
  payload: Record<string, unknown> = {},
): Promise<RefundOutcome> {
  const amount = Number(payment.amount);
  if (payment.status === 'SUCCESS') {
    const instant = payment.provider === 'SANDBOX';
    await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: instant ? 'REFUNDED' : 'REFUND_PENDING',
        refundedAmount: instant ? amount : 0,
        failureReason: instant ? null : 'Refund awaiting settlement via PayHere',
      },
    });
    await tx.paymentTransaction.create({
      data: {
        paymentId: payment.id,
        type: 'REFUND',
        status: instant ? 'SUCCESS' : 'PENDING',
        amount,
        reference,
        payload: { ...payload, provider: payment.provider, settlement: instant ? 'sandbox_instant' : 'payhere_merchant_action' } as Prisma.InputJsonValue,
      },
    });
    return { expectedRefund: amount, settledRefund: instant ? amount : 0, finalStatus: instant ? 'REFUNDED' : 'REFUND_PENDING' };
  }
  if (payment.status === 'REFUND_PENDING') {
    return { expectedRefund: amount, settledRefund: 0, finalStatus: 'REFUND_PENDING' };
  }
  if (payment.status === 'REFUNDED') {
    return { expectedRefund: Number(payment.refundedAmount ?? amount), settledRefund: Number(payment.refundedAmount ?? amount), finalStatus: 'REFUNDED' };
  }
  if (payment.status === 'PENDING') {
    await tx.payment.update({
      where: { id: payment.id },
      data: { status: 'CANCELLED', failureReason: 'Booking cancelled before payment' },
    });
    await tx.paymentTransaction.create({
      data: {
        paymentId: payment.id,
        type: 'CANCEL',
        status: 'SUCCESS',
        amount,
        reference,
        payload: { ...payload, provider: payment.provider } as Prisma.InputJsonValue,
      },
    });
    return { expectedRefund: 0, settledRefund: 0, finalStatus: null };
  }
  return { expectedRefund: 0, settledRefund: 0, finalStatus: null };
}
