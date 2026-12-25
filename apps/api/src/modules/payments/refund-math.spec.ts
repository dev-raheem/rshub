import {
  activeRefundTotal,
  cancellationRefundTarget,
  codCollectedPaise,
  derivePaymentStatus,
  proratedRefundPaise,
  refundableBalance,
} from './refund-math.js';

const charges = { shippingPaise: 4_000, codFeePaise: 1_000 };

describe('refund math', () => {
  it('refunds cancelled items net amounts, plus shipping & COD fee only when everything is cancelled', () => {
    const items = [
      { status: 'CANCELLED', netPaise: 50_000 },
      { status: 'CONFIRMED', netPaise: 30_000 },
    ];
    expect(cancellationRefundTarget(items, charges)).toBe(50_000);
    expect(cancellationRefundTarget(items.map((i) => ({ ...i, status: 'CANCELLED' })), charges)).toBe(85_000);
    expect(cancellationRefundTarget([], charges)).toBe(0);
    expect(cancellationRefundTarget([{ status: 'SHIPPED', netPaise: 10_000 }], charges)).toBe(0);
  });

  it('counts PENDING and PROCESSED refunds against the captured amount, never FAILED ones', () => {
    const refunds = [
      { amountPaise: 10_000, status: 'PROCESSED' },
      { amountPaise: 5_000, status: 'PENDING' },
      { amountPaise: 99_000, status: 'FAILED' },
    ];
    expect(activeRefundTotal(refunds)).toBe(15_000);
    expect(refundableBalance(20_000, refunds)).toBe(5_000);
    expect(refundableBalance(10_000, refunds)).toBe(0); // never negative
  });

  it('derives the payment status from refunds', () => {
    expect(derivePaymentStatus(10_000, [])).toBe('CAPTURED');
    expect(derivePaymentStatus(10_000, [{ amountPaise: 9_999, status: 'PENDING' }])).toBe('PARTIALLY_REFUNDED');
    expect(derivePaymentStatus(10_000, [{ amountPaise: 10_000, status: 'PROCESSED' }])).toBe('REFUNDED');
    expect(derivePaymentStatus(10_000, [{ amountPaise: 10_000, status: 'FAILED' }])).toBe('CAPTURED');
  });

  it('COD: only delivered items (and the charges, once anything was delivered) were collected', () => {
    expect(codCollectedPaise([{ status: 'CONFIRMED', netPaise: 10_000 }], charges)).toBe(0);
    expect(
      codCollectedPaise(
        [
          { status: 'DELIVERED', netPaise: 10_000 },
          { status: 'RETURNED', netPaise: 7_000 },
          { status: 'CANCELLED', netPaise: 3_000 },
        ],
        charges,
      ),
    ).toBe(22_000);
  });

  it('prorates return refunds by quantity, rounding down', () => {
    expect(proratedRefundPaise(10_000, 3, 1)).toBe(3_333);
    expect(proratedRefundPaise(10_000, 3, 3)).toBe(10_000);
    expect(proratedRefundPaise(10_000, 3, 5)).toBe(10_000);
    expect(proratedRefundPaise(10_000, 0, 1)).toBe(0);
    expect(proratedRefundPaise(10_000, 2, 0)).toBe(0);
  });
});
