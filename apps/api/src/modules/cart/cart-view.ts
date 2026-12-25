import { formatINR, LIMITS, type CartLine, type CartView } from '@rshub/shared';
import type { PricedCart } from '../pricing/pricing-context.service.js';

/** Message used both when applying an unknown code and when a stored code no longer exists. */
export const INVALID_COUPON_MESSAGE = 'Invalid coupon code';

export interface RequestedQty {
  variantId: string;
  quantity: number;
}

/**
 * Collapse duplicate variant ids (summing quantities, capped at LIMITS.maxQtyPerLine) while keeping
 * the first-seen order. Guest carts from localStorage can contain duplicates.
 */
export function mergeRequestedLines(items: readonly RequestedQty[]): RequestedQty[] {
  const out = new Map<string, number>();
  for (const i of items) {
    if (i.quantity <= 0) continue;
    out.set(i.variantId, Math.min(LIMITS.maxQtyPerLine, (out.get(i.variantId) ?? 0) + i.quantity));
  }
  return [...out].map(([variantId, quantity]) => ({ variantId, quantity }));
}

/** Customer-facing message when a quantity had to be reduced to what can be bought. */
export function quantityCapWarning(title: string, cap: number, stock: number): string {
  return stock >= LIMITS.maxQtyPerLine && cap === LIMITS.maxQtyPerLine
    ? `You can buy up to ${LIMITS.maxQtyPerLine} units of "${title}".`
    : `Only ${cap} unit(s) of "${title}" are in stock.`;
}

function couponBlock(
  code: string | null,
  priced: PricedCart,
  summaryDiscount: number,
): CartView['coupon'] {
  if (!code) return null;
  const result = priced.pricing.coupon;
  if (priced.couponNotFound || !result) {
    return { code, applied: false, discountPaise: 0, message: INVALID_COUPON_MESSAGE };
  }
  if (!result.ok)
    return { code: result.code, applied: false, discountPaise: 0, message: result.message };
  return {
    code: result.code,
    applied: true,
    discountPaise: summaryDiscount,
    message: result.freeShipping
      ? 'Coupon applied: free delivery on this order.'
      : `Coupon applied: you save ${formatINR(summaryDiscount)}.`,
  };
}

/**
 * Build the public CartView contract from a PricingContextService result.
 *
 * - Purchasable lines carry the quantity that will actually be charged (min(stored, stock, max per line)),
 *   so `sum(lineTotalPaise of inStock lines) === summary.itemsTotalPaise`.
 * - Unavailable lines (inactive product / zero stock) are kept with `inStock=false`, `availableQty=0`
 *   and their stored quantity so the UI can show them; they are excluded from the summary.
 * - Variants that no longer exist (possible only in guest previews) are dropped from `items`; the
 *   pricing warning still tells the shopper something was removed.
 */
export function buildCartView(
  id: string,
  priced: PricedCart,
  couponCode: string | null,
  extraWarnings: readonly string[] = [],
): CartView {
  const items: CartLine[] = priced.lines
    .filter((l) => l.unavailableReason !== 'NOT_FOUND')
    .map((l) => {
      const purchasable = l.available && l.quantity > 0;
      const quantity = purchasable ? l.quantity : l.requestedQty;
      return {
        id: l.cartItemId ?? l.variantId,
        variantId: l.variantId,
        productId: l.productId,
        slug: l.slug,
        title: l.title,
        variantTitle: l.variantTitle,
        imageUrl: l.imageUrl,
        sellerName: l.sellerName,
        quantity,
        unitPricePaise: l.unitPricePaise,
        unitMrpPaise: l.unitMrpPaise,
        lineTotalPaise: l.unitPricePaise * quantity,
        inStock: purchasable,
        availableQty: purchasable ? Math.min(l.stock, LIMITS.maxQtyPerLine) : 0,
        isCodAvailable: l.isCodAvailable,
      };
    });
  const summary = priced.pricing.summary;
  return {
    id,
    items,
    summary,
    coupon: couponBlock(couponCode, priced, summary.couponDiscountPaise),
    warnings: [...new Set([...priced.warnings, ...extraWarnings])],
  };
}
