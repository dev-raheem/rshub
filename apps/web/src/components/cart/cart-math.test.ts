import { describe, expect, it } from 'vitest';
import { blockingLines, describeCoupon, freeShippingProgress, isLineShort, isLineUnavailable, lineMaxQty, normalizeCoupons } from './cart-math';

describe('lineMaxQty', () => {
  it('caps at 10 and live stock, never below 1', () => {
    expect(lineMaxQty({ availableQty: 50, quantity: 1 })).toBe(10);
    expect(lineMaxQty({ availableQty: 3, quantity: 1 })).toBe(3);
    expect(lineMaxQty({ availableQty: 0, quantity: 2 })).toBe(1);
  });
});

describe('availability', () => {
  it('flags out of stock and short lines', () => {
    expect(isLineUnavailable({ inStock: false, availableQty: 0, quantity: 1 })).toBe(true);
    expect(isLineShort({ inStock: true, availableQty: 2, quantity: 3 })).toBe(true);
    expect(isLineShort({ inStock: true, availableQty: 5, quantity: 3 })).toBe(false);
    const items = [
      { inStock: true, availableQty: 5, quantity: 1 },
      { inStock: false, availableQty: 0, quantity: 1 },
      { inStock: true, availableQty: 1, quantity: 2 },
    ];
    expect(blockingLines(items)).toHaveLength(2);
  });
});

describe('freeShippingProgress', () => {
  it('hides without a threshold or items', () => {
    expect(freeShippingProgress({ freeShippingThresholdPaise: 0, amountToFreeShippingPaise: 0, itemCount: 2 }).hidden).toBe(true);
    expect(freeShippingProgress({ freeShippingThresholdPaise: 49_900, amountToFreeShippingPaise: 49_900, itemCount: 0 }).hidden).toBe(true);
  });
  it('reports remaining amount and percent', () => {
    const p = freeShippingProgress({ freeShippingThresholdPaise: 50_000, amountToFreeShippingPaise: 12_500, itemCount: 1 });
    expect(p).toEqual({ hidden: false, unlocked: false, percent: 75, remainingPaise: 12_500 });
  });
  it('unlocks at zero remaining', () => {
    expect(freeShippingProgress({ freeShippingThresholdPaise: 50_000, amountToFreeShippingPaise: 0, itemCount: 1 }).unlocked).toBe(true);
  });
});

describe('normalizeCoupons', () => {
  it('accepts arrays and envelopes, drops junk', () => {
    expect(normalizeCoupons([{ code: 'A' }, null, { foo: 1 }])).toHaveLength(1);
    expect(normalizeCoupons({ items: [{ code: 'B' }] })[0]?.code).toBe('B');
    expect(normalizeCoupons(undefined)).toEqual([]);
  });
});

describe('describeCoupon', () => {
  const fmt = (p: number) => `₹${p / 100}`;
  it('describes percent, flat and shipping coupons', () => {
    expect(describeCoupon({ type: 'PERCENT', value: 10, maxDiscountPaise: 20_000, minOrderPaise: 49_900 }, fmt)).toBe('10% off up to ₹200 on orders above ₹499');
    expect(describeCoupon({ type: 'FLAT', value: 10_000, maxDiscountPaise: null, minOrderPaise: 0 }, fmt)).toBe('₹100 off');
    expect(describeCoupon({ type: 'FREE_SHIPPING', value: 0, maxDiscountPaise: null, minOrderPaise: 0 }, fmt)).toBe('Free delivery');
  });
});
