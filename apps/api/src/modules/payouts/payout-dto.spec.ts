import { CANCELLABLE_PAYOUT_STATUSES, payoutReference, payoutTotals } from './payout-dto.js';
import { createPayoutSchema, markPaidSchema } from './payout-schemas.js';

describe('payoutTotals', () => {
  it('sums line amounts: fees = fixed fees + GST on fees, taxes = TCS + TDS, net = Σ line net', () => {
    const t = payoutTotals([
      {
        grossPaise: 100_000,
        commissionPaise: 10_000,
        fixedFeePaise: 500,
        gstOnFeesPaise: 1_890,
        tcsPaise: 424,
        tdsPaise: 85,
        netPayablePaise: 87_101,
        createdAt: new Date('2026-12-01T10:00:00Z'),
      },
      {
        grossPaise: 50_000,
        commissionPaise: 5_000,
        fixedFeePaise: 0,
        gstOnFeesPaise: 900,
        tcsPaise: 212,
        tdsPaise: 42,
        netPayablePaise: 43_846,
        createdAt: new Date('2026-11-20T10:00:00Z'),
      },
    ]);
    expect(t).toEqual({
      grossPaise: 150_000,
      commissionPaise: 15_000,
      feesPaise: 500 + 1_890 + 900,
      taxesPaise: 424 + 85 + 212 + 42,
      netPaise: 87_101 + 43_846,
      itemCount: 2,
      periodStart: new Date('2026-11-20T10:00:00Z'),
      periodEnd: new Date('2026-12-01T10:00:00Z'),
    });
  });

  it('uses the fallback date for an empty set', () => {
    const at = new Date('2026-12-25T00:00:00Z');
    expect(payoutTotals([], at)).toMatchObject({ itemCount: 0, netPaise: 0, periodStart: at, periodEnd: at });
  });
});

describe('payoutReference', () => {
  it('is PO-<IST year+month>-<6 unambiguous chars>', () => {
    const ref = payoutReference(new Date('2026-12-25T06:00:00Z'), new Uint8Array([0, 1, 2, 3, 4, 31]));
    expect(ref).toBe('PO-202612-ABCDE9');
    expect(ref).toMatch(/^PO-\d{6}-[A-HJ-NP-Z2-9]{6}$/);
  });

  it('uses the IST month (31 Dec 19:00 UTC is already January in India)', () => {
    expect(payoutReference(new Date('2026-12-31T19:00:00Z'), new Uint8Array(6))).toBe('PO-202701-AAAAAA');
  });
});

describe('payout schemas', () => {
  it('PAID payouts are never cancellable', () => {
    expect(CANCELLABLE_PAYOUT_STATUSES).not.toContain('PAID');
    expect(CANCELLABLE_PAYOUT_STATUSES).not.toContain('CANCELLED');
  });

  it('validates create input', () => {
    expect(createPayoutSchema.safeParse({ sellerId: 's1' }).success).toBe(true);
    expect(createPayoutSchema.safeParse({ sellerId: 's1', upToDate: '2026-12-31', commissionIds: ['c1'], notes: 'Dec run' }).success).toBe(true);
    expect(createPayoutSchema.safeParse({ sellerId: 's1', commissionIds: [] }).success).toBe(false);
    expect(createPayoutSchema.safeParse({ sellerId: 's1', upToDate: '31/12/2026' }).success).toBe(false);
    expect(createPayoutSchema.safeParse({}).success).toBe(false);
  });

  it('normalises the UTR and refuses future payment dates', () => {
    expect(markPaidSchema.parse({ utrReference: ' hdfcn52026122512345 ' }).utrReference).toBe('HDFCN52026122512345');
    expect(markPaidSchema.safeParse({ utrReference: 'abc' }).success).toBe(false);
    expect(markPaidSchema.safeParse({ utrReference: 'UTR 123 456' }).success).toBe(false);
    expect(markPaidSchema.safeParse({ utrReference: 'UTR123456', paidAt: new Date(Date.now() + 86_400_000).toISOString() }).success).toBe(false);
    expect(markPaidSchema.parse({ utrReference: 'UTR123456', paidAt: '2026-12-20T10:00:00Z' }).paidAt).toEqual(new Date('2026-12-20T10:00:00Z'));
  });
});
