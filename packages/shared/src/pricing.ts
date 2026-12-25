import { evaluateCoupon, type CouponResult, type CouponRule } from './coupon.js';


/**
 * GST-aware pricing engine (pure). Indian retail prices (MRP / selling price) are TAX-INCLUSIVE.
 * The server recomputes everything with this module at checkout — client totals are never trusted.
 */

export interface GstSplit {
  taxablePaise: number;
  taxPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
}

/** Back out GST from a tax-inclusive amount. Intra-state → CGST+SGST (half each), else IGST. */
export function splitInclusiveGst(grossPaise: number, rateBps: number, intraState: boolean): GstSplit {
  const taxable = rateBps > 0 ? Math.round((grossPaise * 10_000) / (10_000 + rateBps)) : grossPaise;
  const tax = grossPaise - taxable;
  if (intraState) {
    const cgst = Math.floor(tax / 2);
    return { taxablePaise: taxable, taxPaise: tax, cgstPaise: cgst, sgstPaise: tax - cgst, igstPaise: 0 };
  }
  return { taxablePaise: taxable, taxPaise: tax, cgstPaise: 0, sgstPaise: 0, igstPaise: tax };
}

export function isIntraState(sellerStateCode?: string | null, deliveryStateCode?: string | null): boolean {
  return !!sellerStateCode && !!deliveryStateCode && sellerStateCode === deliveryStateCode;
}

export interface PricingSettings {
  freeShippingThresholdPaise: number;
  shippingFeePaise: number;
  codFeePaise: number;
  codEnabled: boolean;
  codMaxOrderPaise: number;
}

export interface PricingLineInput {
  key: string;
  unitPricePaise: number;
  unitMrpPaise: number;
  quantity: number;
  gstRateBps: number;
  sellerId: string;
  sellerStateCode: string;
  categoryPath: string[];
  isCodAvailable?: boolean;
}

export interface PricingInput {
  lines: PricingLineInput[];
  settings: PricingSettings;
  coupon?: CouponRule | null;
  deliveryStateCode?: string | null;
  paymentMethod?: 'COD' | 'RAZORPAY' | null;
  userCouponRedemptions?: number;
  isFirstOrder?: boolean;
  now?: Date;
}

export interface PricedLine extends PricingLineInput {
  lineTotalPaise: number;
  lineMrpPaise: number;
  couponDiscountPaise: number;
  /** amount actually charged for this line after coupon (tax inclusive) */
  netPaise: number;
  gst: GstSplit;
}

export interface PriceSummary {
  itemCount: number;
  itemsMrpPaise: number;
  itemsTotalPaise: number;
  productDiscountPaise: number;
  couponDiscountPaise: number;
  shippingPaise: number;
  codFeePaise: number;
  taxIncludedPaise: number;
  totalPaise: number;
  savingsPaise: number;
  freeShippingThresholdPaise: number;
  amountToFreeShippingPaise: number;
}

export interface PricingResult {
  lines: PricedLine[];
  summary: PriceSummary;
  coupon: (CouponResult & { code: string }) | null;
  codAllowed: boolean;
  codUnavailableReason: string | null;
}

export function priceOrder(input: PricingInput): PricingResult {
  const { settings } = input;
  const base = input.lines.map((l) => ({
    ...l,
    lineTotalPaise: l.unitPricePaise * l.quantity,
    lineMrpPaise: Math.max(l.unitMrpPaise, l.unitPricePaise) * l.quantity,
  }));

  let couponResult: (CouponResult & { code: string }) | null = null;
  let allocation: Record<string, number> = {};
  let freeShippingByCoupon = false;
  if (input.coupon) {
    const r = evaluateCoupon(input.coupon, {
      lines: base.map((l) => ({
        key: l.key,
        lineTotalPaise: l.lineTotalPaise,
        categoryPath: l.categoryPath,
        sellerId: l.sellerId,
      })),
      now: input.now,
      userRedemptions: input.userCouponRedemptions,
      isFirstOrder: input.isFirstOrder,
    });
    couponResult = { ...r, code: input.coupon.code };
    if (r.ok) {
      allocation = r.allocation;
      freeShippingByCoupon = r.freeShipping;
    }
  }

  const lines: PricedLine[] = base.map((l) => {
    const couponDiscountPaise = allocation[l.key] ?? 0;
    const netPaise = l.lineTotalPaise - couponDiscountPaise;
    return {
      ...l,
      couponDiscountPaise,
      netPaise,
      gst: splitInclusiveGst(netPaise, l.gstRateBps, isIntraState(l.sellerStateCode, input.deliveryStateCode)),
    };
  });

  const itemsTotal = lines.reduce((s, l) => s + l.lineTotalPaise, 0);
  const itemsMrp = lines.reduce((s, l) => s + l.lineMrpPaise, 0);
  const couponDiscount = lines.reduce((s, l) => s + l.couponDiscountPaise, 0);
  const afterCoupon = itemsTotal - couponDiscount;

  const qualifiesFreeShipping = afterCoupon >= settings.freeShippingThresholdPaise;
  const shipping =
    lines.length === 0 || freeShippingByCoupon || qualifiesFreeShipping ? 0 : settings.shippingFeePaise;

  let codAllowed = settings.codEnabled;
  let codUnavailableReason: string | null = settings.codEnabled ? null : 'Cash on Delivery is currently unavailable.';
  if (codAllowed && lines.some((l) => l.isCodAvailable === false)) {
    codAllowed = false;
    codUnavailableReason = 'Some items in your cart are not eligible for Cash on Delivery.';
  }
  if (codAllowed && afterCoupon + shipping > settings.codMaxOrderPaise) {
    codAllowed = false;
    codUnavailableReason = 'Cash on Delivery is not available for orders of this value.';
  }
  const codFee = input.paymentMethod === 'COD' && codAllowed ? settings.codFeePaise : 0;

  const total = afterCoupon + shipping + codFee;
  const productDiscount = itemsMrp - itemsTotal;

  return {
    lines,
    coupon: couponResult,
    codAllowed,
    codUnavailableReason,
    summary: {
      itemCount: lines.reduce((s, l) => s + l.quantity, 0),
      itemsMrpPaise: itemsMrp,
      itemsTotalPaise: itemsTotal,
      productDiscountPaise: productDiscount,
      couponDiscountPaise: couponDiscount,
      shippingPaise: shipping,
      codFeePaise: codFee,
      taxIncludedPaise: lines.reduce((s, l) => s + l.gst.taxPaise, 0),
      totalPaise: total,
      savingsPaise: productDiscount + couponDiscount,
      freeShippingThresholdPaise: settings.freeShippingThresholdPaise,
      amountToFreeShippingPaise: Math.max(0, settings.freeShippingThresholdPaise - afterCoupon),
    },
  };
}

