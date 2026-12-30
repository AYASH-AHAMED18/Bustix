import { RefundOutcome, refundPaymentInTransaction } from '../refund.util';

function makeTx() {
  const updates: any[] = [];
  const created: any[] = [];
  return {
    updates,
    created,
    payment: { update: async (args: any) => { updates.push(args); return args; } },
    paymentTransaction: { create: async (args: any) => { created.push(args); return args; } },
  } as any;
}

describe('refundPaymentInTransaction', () => {
  it('settles refunds instantly for sandbox payments', async () => {
    const tx = makeTx();
    const result = await refundPaymentInTransaction(tx, {
      id: 'p1', provider: 'SANDBOX', amount: 500, status: 'SUCCESS',
    }, 'ref-1');
    expect(result).toEqual({ expectedRefund: 500, settledRefund: 500, finalStatus: 'REFUNDED' });
    expect(tx.updates[0].data.status).toBe('REFUNDED');
  });

  it('marks payhere refunds as REFUND_PENDING', async () => {
    const tx = makeTx();
    const result = await refundPaymentInTransaction(tx, {
      id: 'p2', provider: 'PAYHERE', amount: 700, status: 'SUCCESS',
    }, 'ref-2');
    expect(result.finalStatus).toBe('REFUND_PENDING');
    expect(result.settledRefund).toBe(0);
  });

  it('cancels pending payments without refund', async () => {
    const tx = makeTx();
    const result = await refundPaymentInTransaction(tx, {
      id: 'p3', provider: 'SANDBOX', amount: 300, status: 'PENDING',
    }, 'ref-3');
    expect(result).toEqual({ expectedRefund: 0, settledRefund: 0, finalStatus: null });
    expect(tx.updates[0].data.status).toBe('CANCELLED');
  });
});
