import { foldCommissionGroups, type CommissionStatusGroup } from './commission-dto.js';
import { commissionReportQuerySchema, createCommissionRuleSchema, scopeProblems, updateCommissionRuleSchema } from './commission-schemas.js';

describe('scopeProblems', () => {
  it('enforces which target ids each scope takes', () => {
    expect(scopeProblems({ scope: 'DEFAULT' })).toEqual([]);
    expect(scopeProblems({ scope: 'DEFAULT', sellerId: 's1' }).map((p) => p.path)).toEqual(['sellerId']);
    expect(scopeProblems({ scope: 'CATEGORY', categoryId: 'c1' })).toEqual([]);
    expect(scopeProblems({ scope: 'CATEGORY' }).map((p) => p.path)).toEqual(['categoryId']);
    expect(scopeProblems({ scope: 'CATEGORY', categoryId: 'c1', sellerId: 's1' }).map((p) => p.path)).toEqual(['sellerId']);
    expect(scopeProblems({ scope: 'SELLER', sellerId: 's1' })).toEqual([]);
    expect(scopeProblems({ scope: 'SELLER', sellerId: 's1', categoryId: 'c1' }).map((p) => p.path)).toEqual(['categoryId']);
    expect(scopeProblems({ scope: 'SELLER_CATEGORY', sellerId: 's1', categoryId: 'c1' })).toEqual([]);
    expect(scopeProblems({ scope: 'SELLER_CATEGORY' }).map((p) => p.path).sort()).toEqual(['categoryId', 'sellerId']);
  });
});

describe('createCommissionRuleSchema', () => {
  it('validates rate bounds, defaults the fixed fee and reports scope problems on the right path', () => {
    const ok = createCommissionRuleSchema.parse({ scope: 'CATEGORY', categoryId: 'c1', rateBps: 1200 });
    expect(ok).toMatchObject({ scope: 'CATEGORY', categoryId: 'c1', rateBps: 1200, fixedFeePaise: 0 });
    expect(createCommissionRuleSchema.safeParse({ scope: 'DEFAULT', rateBps: 10_001 }).success).toBe(false);
    expect(createCommissionRuleSchema.safeParse({ scope: 'DEFAULT', rateBps: -1 }).success).toBe(false);
    expect(createCommissionRuleSchema.safeParse({ scope: 'DEFAULT', rateBps: 12.5 }).success).toBe(false);
    expect(createCommissionRuleSchema.safeParse({ scope: 'DEFAULT', rateBps: 0, fixedFeePaise: -1 }).success).toBe(false);
    const bad = createCommissionRuleSchema.safeParse({ scope: 'SELLER', rateBps: 500 });
    expect(bad.success).toBe(false);
    expect(bad.error!.issues.map((i) => i.path.join('.'))).toEqual(['sellerId']);
  });

  it('update requires at least one field', () => {
    expect(updateCommissionRuleSchema.safeParse({}).success).toBe(false);
    expect(updateCommissionRuleSchema.safeParse({ isActive: false }).success).toBe(true);
    expect(updateCommissionRuleSchema.safeParse({ note: null }).success).toBe(true);
  });

  it('report query defaults to JSON and rejects inverted ranges', () => {
    expect(commissionReportQuerySchema.parse({})).toEqual({ format: 'json' });
    expect(commissionReportQuerySchema.safeParse({ format: 'xlsx' }).success).toBe(false);
    expect(commissionReportQuerySchema.safeParse({ from: '2026-12-10', to: '2026-12-01' }).success).toBe(false);
  });
});

describe('foldCommissionGroups', () => {
  const group = (status: CommissionStatusGroup['status'], count: number, base: number): CommissionStatusGroup => ({
    status,
    _count: { _all: count },
    _sum: {
      grossPaise: base,
      commissionPaise: base / 10,
      fixedFeePaise: 100 * count,
      gstOnFeesPaise: 50 * count,
      tcsPaise: 5 * count,
      tdsPaise: 1 * count,
      netPayablePaise: base - base / 10 - 156 * count,
    },
  });

  it('totals every status except REVERSED, which is reported separately', () => {
    const f = foldCommissionGroups([group('PENDING', 2, 200_000), group('PAID', 1, 100_000), group('REVERSED', 3, 50_000)]);
    expect(f.totals).toEqual({
      count: 3,
      grossPaise: 300_000,
      commissionPaise: 30_000,
      fixedFeePaise: 300,
      gstOnFeesPaise: 150,
      tcsPaise: 15,
      tdsPaise: 3,
      netPayablePaise: 300_000 - 30_000 - 468,
    });
    expect(f.reversed).toEqual({ count: 3, grossPaise: 50_000 });
    expect(f.byStatus.map((b) => b.status)).toEqual(['PENDING', 'ELIGIBLE', 'IN_PAYOUT', 'PAID', 'REVERSED']);
    expect(f.byStatus.find((b) => b.status === 'ELIGIBLE')).toEqual({ status: 'ELIGIBLE', count: 0, grossPaise: 0, netPayablePaise: 0 });
    expect(f.byStatus.find((b) => b.status === 'PENDING')!.count).toBe(2);
  });

  it('handles null sums and no groups', () => {
    const f = foldCommissionGroups([]);
    expect(f.totals.count).toBe(0);
    const g: CommissionStatusGroup = {
      status: 'ELIGIBLE',
      _count: { _all: 0 },
      _sum: { grossPaise: null, commissionPaise: null, fixedFeePaise: null, gstOnFeesPaise: null, tcsPaise: null, tdsPaise: null, netPayablePaise: null },
    };
    expect(foldCommissionGroups([g]).totals.grossPaise).toBe(0);
  });
});
