import { LIMITS, priceOrder, type CouponRule, type PricingSettings } from '@rshub/shared';
import type { LoadedLine, PricedCart } from '../pricing/pricing-context.service.js';
import {
  buildCartView,
  INVALID_COUPON_MESSAGE,
  mergeRequestedLines,
  quantityCapWarning,
} from './cart-view.js';

const settings: PricingSettings = {
  freeShippingThresholdPaise: 49_900,
  shippingFeePaise: 4_000,
  codFeePaise: 0,
  codEnabled: true,
  codMaxOrderPaise: 5_000_000,
};

function line(over: Partial<LoadedLine> & { variantId: string }): LoadedLine {
  return {
    cartItemId: `ci_${over.variantId}`,
    requestedQty: 1,
    quantity: 1,
    available: true,
    unavailableReason: null,
    stock: 20,
    productId: `p_${over.variantId}`,
    slug: `slug-${over.variantId}`,
    title: `Title ${over.variantId}`,
    variantTitle: 'Black',
    sku: `SKU-${over.variantId}`,
    imageUrl: 'https://cdn.test/a.webp',
    unitPricePaise: 10_000,
    unitMrpPaise: 15_000,
    gstRateBps: 1800,
    hsnCode: '8517',
    isCodAvailable: true,
    isReturnable: true,
    returnWindowDays: 7,
    categoryId: 'cat',
    categoryPath: ['cat'],
    sellerId: 's1',
    sellerName: 'Store',
    sellerStateCode: 'MH',
    ...over,
  };
}

/** Mirrors PricingContextService.price(): only available lines with quantity > 0 are priced. */
function priced(
  lines: LoadedLine[],
  coupon: CouponRule | null = null,
  extra: Partial<PricedCart> = {},
): PricedCart {
  const priceable = lines.filter((l) => l.available && l.quantity > 0);
  const pricing = priceOrder({
    lines: priceable.map((l) => ({
      key: l.variantId,
      unitPricePaise: l.unitPricePaise,
      unitMrpPaise: l.unitMrpPaise,
      quantity: l.quantity,
      gstRateBps: l.gstRateBps,
      sellerId: l.sellerId,
      sellerStateCode: l.sellerStateCode,
      categoryPath: l.categoryPath,
      isCodAvailable: l.isCodAvailable,
    })),
    settings,
    coupon,
  });
  return {
    lines,
    pricing,
    coupon: coupon ? { id: 'c1', code: coupon.code } : null,
    couponNotFound: false,
    warnings: [],
    ...extra,
  };
}

describe('mergeRequestedLines', () => {
  it('sums duplicates, keeps first-seen order and caps at the per-line maximum', () => {
    expect(
      mergeRequestedLines([
        { variantId: 'a', quantity: 2 },
        { variantId: 'b', quantity: 1 },
        { variantId: 'a', quantity: 3 },
        { variantId: 'c', quantity: 9 },
        { variantId: 'c', quantity: 9 },
      ]),
    ).toEqual([
      { variantId: 'a', quantity: 5 },
      { variantId: 'b', quantity: 1 },
      { variantId: 'c', quantity: LIMITS.maxQtyPerLine },
    ]);
  });
});

describe('quantityCapWarning', () => {
  it('distinguishes the per-line limit from low stock', () => {
    expect(quantityCapWarning('Phone', 10, 50)).toBe('You can buy up to 10 units of "Phone".');
    expect(quantityCapWarning('Phone', 3, 3)).toBe('Only 3 unit(s) of "Phone" are in stock.');
  });
});

describe('buildCartView', () => {
  it('maps lines and reconciles line totals with the summary', () => {
    const lines = [
      line({ variantId: 'a', requestedQty: 2, quantity: 2 }),
      line({ variantId: 'b', unitPricePaise: 25_050, unitMrpPaise: 25_050 }),
    ];
    const view = buildCartView('cart1', priced(lines), null);
    expect(view.id).toBe('cart1');
    expect(view.coupon).toBeNull();
    expect(view.items).toHaveLength(2);
    expect(view.items[0]).toMatchObject({
      id: 'ci_a',
      variantId: 'a',
      productId: 'p_a',
      quantity: 2,
      unitPricePaise: 10_000,
      lineTotalPaise: 20_000,
      inStock: true,
      availableQty: 10,
    });
    const inStockTotal = view.items
      .filter((i) => i.inStock)
      .reduce((s, i) => s + i.lineTotalPaise, 0);
    expect(inStockTotal).toBe(view.summary.itemsTotalPaise);
    expect(view.summary.itemCount).toBe(3);
  });

  it('keeps unavailable lines (flagged) out of the summary and drops vanished variants', () => {
    const lines = [
      line({ variantId: 'a' }),
      line({
        variantId: 'oos',
        requestedQty: 3,
        quantity: 0,
        available: false,
        unavailableReason: 'OUT_OF_STOCK',
        stock: 0,
      }),
      line({
        variantId: 'hidden',
        requestedQty: 1,
        quantity: 0,
        available: false,
        unavailableReason: 'INACTIVE',
      }),
      line({
        variantId: 'gone',
        requestedQty: 1,
        quantity: 0,
        available: false,
        unavailableReason: 'NOT_FOUND',
        productId: '',
        slug: '',
      }),
    ];
    const view = buildCartView(
      'cart1',
      priced(lines, null, { warnings: ['w1', 'w1', 'w2'] }),
      null,
      ['w3'],
    );
    expect(view.items.map((i) => i.variantId)).toEqual(['a', 'oos', 'hidden']);
    expect(view.items[1]).toMatchObject({ inStock: false, availableQty: 0, quantity: 3 });
    expect(view.summary.itemsTotalPaise).toBe(10_000);
    expect(view.warnings).toEqual(['w1', 'w2', 'w3']);
  });

  it('reports the purchasable (stock-capped) quantity for partially available lines', () => {
    const view = buildCartView(
      'c',
      priced([line({ variantId: 'a', requestedQty: 5, quantity: 3, stock: 3 })]),
      null,
    );
    expect(view.items[0]).toMatchObject({ quantity: 3, availableQty: 3, lineTotalPaise: 30_000 });
  });

  it('describes applied, rejected and unknown coupons', () => {
    const lines = [line({ variantId: 'a', requestedQty: 6, quantity: 6 })];
    const rule: CouponRule = {
      code: 'SAVE10',
      type: 'PERCENT',
      value: 1000,
      isActive: true,
      maxDiscountPaise: null,
      minOrderPaise: 0,
    };
    const ok = buildCartView('c', priced(lines, rule), 'SAVE10');
    expect(ok.coupon).toEqual({
      code: 'SAVE10',
      applied: true,
      discountPaise: 6_000,
      message: 'Coupon applied: you save ₹60.',
    });
    expect(ok.summary.couponDiscountPaise).toBe(6_000);

    const rejected = buildCartView(
      'c',
      priced(lines, { ...rule, minOrderPaise: 1_000_000 }),
      'SAVE10',
    );
    expect(rejected.coupon).toMatchObject({ code: 'SAVE10', applied: false, discountPaise: 0 });
    expect(rejected.coupon?.message).toMatch(/Add items worth/);
    expect(rejected.summary.couponDiscountPaise).toBe(0);

    const unknown = buildCartView('c', priced(lines, null, { couponNotFound: true }), 'NOPE');
    expect(unknown.coupon).toEqual({
      code: 'NOPE',
      applied: false,
      discountPaise: 0,
      message: INVALID_COUPON_MESSAGE,
    });

    const free = buildCartView(
      'c',
      priced([line({ variantId: 'a' })], {
        code: 'SHIPFREE',
        type: 'FREE_SHIPPING',
        value: 0,
        isActive: true,
      }),
      'SHIPFREE',
    );
    expect(free.coupon).toMatchObject({
      applied: true,
      discountPaise: 0,
      message: 'Coupon applied: free delivery on this order.',
    });
    expect(free.summary.shippingPaise).toBe(0);
  });
});
