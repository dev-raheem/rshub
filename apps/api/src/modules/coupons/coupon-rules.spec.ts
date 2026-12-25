import {
  couponLabel,
  couponStatus,
  couponStatusWhere,
  COUPON_STATUS_FILTERS,
  type CouponStatusFields,
} from './coupon-rules.js';

const now = new Date('2026-06-15T12:00:00Z');
const day = 86_400_000;
const base: CouponStatusFields = {
  isActive: true,
  startsAt: null,
  endsAt: null,
  usageLimit: null,
  usedCount: 0,
};

describe('couponStatus', () => {
  it('applies the documented precedence', () => {
    expect(couponStatus(base, now)).toBe('ACTIVE');
    expect(couponStatus({ ...base, startsAt: new Date(now.getTime() + day) }, now)).toBe(
      'UPCOMING',
    );
    expect(couponStatus({ ...base, endsAt: new Date(now.getTime() - 1) }, now)).toBe('EXPIRED');
    expect(couponStatus({ ...base, isActive: false }, now)).toBe('INACTIVE');
    expect(couponStatus({ ...base, usageLimit: 5, usedCount: 5 }, now)).toBe('EXHAUSTED');
    // expired wins over inactive; inactive wins over exhausted; exhausted wins over upcoming
    expect(
      couponStatus({ ...base, isActive: false, endsAt: new Date(now.getTime() - day) }, now),
    ).toBe('EXPIRED');
    expect(couponStatus({ ...base, isActive: false, usageLimit: 1, usedCount: 1 }, now)).toBe(
      'INACTIVE',
    );
    expect(
      couponStatus(
        { ...base, usageLimit: 1, usedCount: 1, startsAt: new Date(now.getTime() + day) },
        now,
      ),
    ).toBe('EXHAUSTED');
    // boundaries: a coupon ending exactly now is still valid (engine uses endsAt < now)
    expect(couponStatus({ ...base, endsAt: now, startsAt: now }, now)).toBe('ACTIVE');
  });
});

describe('couponStatusWhere', () => {
  const ref = { name: 'usageLimit', modelName: 'Coupon', typeName: 'Int', isList: false } as never;
  it('builds a filter for every status', () => {
    for (const s of COUPON_STATUS_FILTERS) expect(couponStatusWhere(s, now, ref)).toBeTruthy();
    expect(couponStatusWhere('expired', now, ref)).toEqual({ endsAt: { lt: now } });
    expect(JSON.stringify(couponStatusWhere('active', now, ref))).toContain('"isActive":true');
  });
});

describe('couponLabel', () => {
  it('describes each coupon type', () => {
    expect(
      couponLabel({
        type: 'PERCENT',
        value: 1000,
        maxDiscountPaise: 10_000,
        minOrderPaise: 49_900,
      }),
    ).toBe('10% off up to ₹100 on orders of ₹499 or more');
    expect(
      couponLabel({ type: 'PERCENT', value: 1250, maxDiscountPaise: null, minOrderPaise: 0 }),
    ).toBe('12.5% off');
    expect(
      couponLabel({ type: 'FLAT', value: 15_000, maxDiscountPaise: null, minOrderPaise: 99_900 }),
    ).toBe('₹150 off on orders of ₹999 or more');
    expect(
      couponLabel({ type: 'FREE_SHIPPING', value: 0, maxDiscountPaise: null, minOrderPaise: 0 }),
    ).toBe('Free delivery');
  });
});
