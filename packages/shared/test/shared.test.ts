import { describe, expect, it } from 'vitest';
import {
  allocateProportionally,
  canTransition,
  computeSettlement,
  deriveOrderStatus,
  discountPercent,
  evaluateCoupon,
  financialYear,
  formatINR,
  normalizeIndianPhone,
  priceOrder,
  resolveCommissionRule,
  slugify,
  splitInclusiveGst,
  placeOrderSchema,
  registerSchema,
  productUpsertSchema,
  type CouponRule,
  type PricingSettings,
} from '../src/index.js';

const settings: PricingSettings = {
  freeShippingThresholdPaise: 49_900,
  shippingFeePaise: 4_000,
  codFeePaise: 1_000,
  codEnabled: true,
  codMaxOrderPaise: 5_000_000,
};

describe('money', () => {
  it('formats INR with Indian grouping', () => {
    expect(formatINR(1_499_900)).toBe('₹14,999');
    expect(formatINR(1_00_00_000_00)).toBe('₹1,00,00,000');
    expect(formatINR(14_950)).toBe('₹149.50');
  });
  it('computes floored discount percent', () => {
    expect(discountPercent(10_000, 6_999)).toBe(30);
    expect(discountPercent(10_000, 10_000)).toBe(0);
    expect(discountPercent(0, 100)).toBe(0);
  });
});

describe('GST', () => {
  it('backs out 18% inclusive GST and splits CGST/SGST intra-state', () => {
    const s = splitInclusiveGst(118_00, 1800, true);
    expect(s.taxablePaise).toBe(100_00);
    expect(s.cgstPaise + s.sgstPaise).toBe(18_00);
    expect(s.igstPaise).toBe(0);
  });
  it('uses IGST inter-state and handles odd paise', () => {
    const s = splitInclusiveGst(99_999, 1800, false);
    expect(s.taxablePaise + s.taxPaise).toBe(99_999);
    expect(s.igstPaise).toBe(s.taxPaise);
  });
  it('zero-rated items have no tax', () => {
    expect(splitInclusiveGst(50_000, 0, true).taxPaise).toBe(0);
  });
});

describe('coupons', () => {
  const lines = [
    { key: 'a', lineTotalPaise: 60_000, categoryPath: ['electronics', 'laptops'], sellerId: 's1' },
    { key: 'b', lineTotalPaise: 40_000, categoryPath: ['fashion'], sellerId: 's2' },
  ];
  const base: CouponRule = { code: 'SAVE10', type: 'PERCENT', value: 1000, isActive: true };

  it('applies percent with cap and allocates exactly', () => {
    const r = evaluateCoupon({ ...base, maxDiscountPaise: 5_000 }, { lines });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.discountPaise).toBe(5_000);
      expect(Object.values(r.allocation).reduce((a, b) => a + b, 0)).toBe(5_000);
    }
  });
  it('respects category scope using ancestor path', () => {
    const r = evaluateCoupon({ ...base, categoryIds: ['electronics'] }, { lines });
    expect(r.ok && r.discountPaise).toBe(6_000);
  });
  it('rejects expired, min order, user limit and first-order coupons', () => {
    expect(evaluateCoupon({ ...base, endsAt: new Date(Date.now() - 1000) }, { lines }).ok).toBe(false);
    const min = evaluateCoupon({ ...base, minOrderPaise: 200_000 }, { lines });
    expect(min.ok === false && min.reason).toBe('MIN_ORDER_NOT_MET');
    expect(evaluateCoupon({ ...base, usagePerUser: 1 }, { lines, userRedemptions: 1 }).ok).toBe(false);
    expect(evaluateCoupon({ ...base, firstOrderOnly: true }, { lines, isFirstOrder: false }).ok).toBe(false);
    expect(evaluateCoupon({ ...base, usageLimit: 5, usedCount: 5 }, { lines }).ok).toBe(false);
  });
  it('flat discount never exceeds eligible subtotal', () => {
    const r = evaluateCoupon({ ...base, type: 'FLAT', value: 999_999, sellerId: 's2' }, { lines });
    expect(r.ok && r.discountPaise).toBe(40_000);
  });
  it('largest remainder allocation sums exactly', () => {
    const a = allocateProportionally(100, [
      { key: 'x', weight: 1 },
      { key: 'y', weight: 1 },
      { key: 'z', weight: 1 },
    ]);
    expect(a.x! + a.y! + a.z!).toBe(100);
  });
});

describe('priceOrder', () => {
  const line = {
    key: 'v1',
    unitPricePaise: 30_000,
    unitMrpPaise: 40_000,
    quantity: 2,
    gstRateBps: 1800,
    sellerId: 's1',
    sellerStateCode: 'MH',
    categoryPath: ['c1'],
    isCodAvailable: true,
  };
  it('free shipping above threshold, totals reconcile', () => {
    const r = priceOrder({ lines: [line], settings, deliveryStateCode: 'MH' });
    expect(r.summary.itemsTotalPaise).toBe(60_000);
    expect(r.summary.itemsMrpPaise).toBe(80_000);
    expect(r.summary.productDiscountPaise).toBe(20_000);
    expect(r.summary.shippingPaise).toBe(0);
    expect(r.summary.totalPaise).toBe(60_000);
    expect(r.lines[0]!.gst.cgstPaise).toBeGreaterThan(0);
  });
  it('charges shipping below threshold and COD fee when COD', () => {
    const r = priceOrder({
      lines: [{ ...line, quantity: 1, unitPricePaise: 10_000 }],
      settings,
      deliveryStateCode: 'KA',
      paymentMethod: 'COD',
    });
    expect(r.summary.shippingPaise).toBe(4_000);
    expect(r.summary.codFeePaise).toBe(1_000);
    expect(r.summary.totalPaise).toBe(15_000);
    expect(r.lines[0]!.gst.igstPaise).toBeGreaterThan(0);
  });
  it('blocks COD when an item is not COD eligible or order too large', () => {
    expect(priceOrder({ lines: [{ ...line, isCodAvailable: false }], settings }).codAllowed).toBe(false);
    expect(
      priceOrder({ lines: [{ ...line, unitPricePaise: 4_000_000, unitMrpPaise: 4_000_000 }], settings }).codAllowed,
    ).toBe(false);
  });
  it('coupon reduces taxable value and total', () => {
    const r = priceOrder({
      lines: [line],
      settings,
      coupon: { code: 'FLAT50', type: 'FLAT', value: 5_000, isActive: true },
    });
    expect(r.summary.couponDiscountPaise).toBe(5_000);
    expect(r.summary.totalPaise).toBe(55_000);
    expect(r.lines[0]!.netPaise).toBe(55_000);
    // dropping below the free-shipping threshold after a coupon re-adds shipping
    const r2 = priceOrder({
      lines: [line],
      settings,
      coupon: { code: 'FLAT200', type: 'FLAT', value: 20_000, isActive: true },
    });
    expect(r2.summary.shippingPaise).toBe(4_000);
    expect(r2.summary.totalPaise).toBe(44_000);
  });
});

describe('order state machine', () => {
  it('allows the happy path and blocks skipping', () => {
    expect(canTransition('CONFIRMED', 'PROCESSING', 'SELLER')).toBe(true);
    expect(canTransition('CONFIRMED', 'DELIVERED', 'ADMIN')).toBe(false);
    expect(canTransition('SHIPPED', 'CANCELLED', 'CUSTOMER')).toBe(false);
    expect(canTransition('PACKED', 'CANCELLED', 'CUSTOMER')).toBe(true);
    expect(canTransition('PENDING_PAYMENT', 'CONFIRMED', 'CUSTOMER')).toBe(false);
    expect(canTransition('RETURN_REQUESTED', 'DELIVERED', 'CUSTOMER')).toBe(false);
    expect(canTransition('RETURN_REQUESTED', 'DELIVERED', 'SELLER')).toBe(true);
    expect(canTransition('CANCELLED', 'REFUND_INITIATED')).toBe(false);
  });
  it('derives aggregate status', () => {
    expect(deriveOrderStatus(['SHIPPED', 'DELIVERED'])).toBe('SHIPPED');
    expect(deriveOrderStatus(['DELIVERED', 'CANCELLED'])).toBe('DELIVERED');
    expect(deriveOrderStatus(['CANCELLED', 'CANCELLED'])).toBe('CANCELLED');
    expect(deriveOrderStatus(['DELIVERED', 'RETURN_REQUESTED'])).toBe('RETURN_REQUESTED');
    expect(deriveOrderStatus(['REFUNDED', 'REFUNDED'])).toBe('REFUNDED');
    expect(deriveOrderStatus(['PENDING_PAYMENT', 'PENDING_PAYMENT'])).toBe('PENDING_PAYMENT');
  });
});

describe('commission', () => {
  const rules = [
    { id: 'd', scope: 'DEFAULT' as const, rateBps: 1000, fixedFeePaise: 0, isActive: true },
    { id: 'c', scope: 'CATEGORY' as const, categoryId: 'electronics', rateBps: 800, fixedFeePaise: 0, isActive: true },
    { id: 'cl', scope: 'CATEGORY' as const, categoryId: 'laptops', rateBps: 500, fixedFeePaise: 0, isActive: true },
    { id: 's', scope: 'SELLER' as const, sellerId: 's1', rateBps: 700, fixedFeePaise: 0, isActive: true },
    { id: 'sc', scope: 'SELLER_CATEGORY' as const, sellerId: 's2', categoryId: 'electronics', rateBps: 300, fixedFeePaise: 0, isActive: true },
  ];
  it('applies precedence', () => {
    expect(resolveCommissionRule(rules, 's9', ['electronics', 'laptops'])?.id).toBe('cl');
    expect(resolveCommissionRule(rules, 's9', ['fashion'])?.id).toBe('d');
    expect(resolveCommissionRule(rules, 's1', ['electronics'])?.id).toBe('s');
    expect(resolveCommissionRule(rules, 's2', ['electronics', 'laptops'])?.id).toBe('sc');
  });
  it('computes settlement', () => {
    const s = computeSettlement({
      lineTotalPaise: 100_000,
      taxablePaise: 84_746,
      rateBps: 1000,
      fixedFeePaise: 1_000,
      commissionGstRateBps: 1800,
      tcsRateBps: 50,
      tdsRateBps: 10,
    });
    expect(s.commissionPaise).toBe(10_000);
    expect(s.gstOnFeesPaise).toBe(1_980);
    expect(s.netPayablePaise).toBe(100_000 - 11_000 - 1_980 - s.tcsPaise - s.tdsPaise);
  });
});

describe('text helpers & schemas', () => {
  it('slugify', () => {
    expect(slugify("Men's Fashion & Shoes")).toBe('men-s-fashion-and-shoes');
  });
  it('normalizes Indian phones', () => {
    expect(normalizeIndianPhone('98765 43210')).toBe('+919876543210');
    expect(normalizeIndianPhone('+91-9876543210')).toBe('+919876543210');
    expect(normalizeIndianPhone('12345')).toBeNull();
    expect(normalizeIndianPhone('5876543210')).toBeNull();
  });
  it('financial year', () => {
    expect(financialYear(new Date('2026-12-24T10:00:00Z'))).toBe('2026-27');
    expect(financialYear(new Date('2027-03-31T10:00:00Z'))).toBe('2026-27');
    expect(financialYear(new Date('2027-04-01T10:00:00Z'))).toBe('2027-28');
  });
  it('validates register + order schemas', () => {
    expect(registerSchema.safeParse({ name: 'Asha', email: 'A@B.COM', password: 'secret123' }).data?.email).toBe('a@b.com');
    expect(registerSchema.safeParse({ name: 'Asha', email: 'x', password: 'short' }).success).toBe(false);
    expect(placeOrderSchema.safeParse({ addressId: 'a1', paymentMethod: 'UPI' }).success).toBe(false);
  });
  it('rejects variants priced above MRP', () => {
    const r = productUpsertSchema.safeParse({
      title: 'Test product title',
      description: 'A long enough description for the product.',
      categoryId: 'c1',
      hsnCode: '8517',
      gstRateBps: 1800,
      images: [{ url: 'https://x/y.jpg' }],
      variants: [{ sku: 'SKU-1', pricePaise: 20_000, mrpPaise: 10_000, stock: 5 }],
    });
    expect(r.success).toBe(false);
  });
});
