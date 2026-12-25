import type { CartLine, PriceSummary } from '@rshub/shared';

/** Max quantity a stepper may offer for a line (per-line cap and live stock). */
export function lineMaxQty(line: Pick<CartLine, 'availableQty' | 'quantity'>, cap = 10): number {
  const stock = Number.isFinite(line.availableQty) ? Math.max(0, line.availableQty) : cap;
  return Math.max(1, Math.min(cap, stock));
}

/** A line that cannot be bought as-is: out of stock or more units than available. */
export function isLineUnavailable(line: Pick<CartLine, 'inStock' | 'availableQty' | 'quantity'>): boolean {
  return !line.inStock || line.availableQty <= 0;
}

export function isLineShort(line: Pick<CartLine, 'inStock' | 'availableQty' | 'quantity'>): boolean {
  return line.inStock && line.availableQty > 0 && line.quantity > line.availableQty;
}

export function blockingLines<T extends Pick<CartLine, 'inStock' | 'availableQty' | 'quantity'>>(items: readonly T[]): T[] {
  return items.filter((l) => isLineUnavailable(l) || isLineShort(l));
}

export interface FreeShippingProgress {
  /** no threshold configured / nothing in the cart */
  hidden: boolean;
  unlocked: boolean;
  /** 0–100 */
  percent: number;
  remainingPaise: number;
}

export function freeShippingProgress(s: Pick<PriceSummary, 'freeShippingThresholdPaise' | 'amountToFreeShippingPaise' | 'itemCount'>): FreeShippingProgress {
  const threshold = s.freeShippingThresholdPaise;
  if (!threshold || threshold <= 0 || s.itemCount <= 0) return { hidden: true, unlocked: false, percent: 0, remainingPaise: 0 };
  const remaining = Math.max(0, s.amountToFreeShippingPaise);
  if (remaining === 0) return { hidden: false, unlocked: true, percent: 100, remainingPaise: 0 };
  const percent = Math.min(99, Math.max(2, Math.round(((threshold - remaining) / threshold) * 100)));
  return { hidden: false, unlocked: false, percent, remainingPaise: remaining };
}

/** Public offers from GET /coupons/available (apps/api coupons/coupon-dto.ts AvailableCoupon). */
export interface AvailableCoupon {
  code: string;
  description: string | null;
  type: 'PERCENT' | 'FLAT' | 'FREE_SHIPPING';
  value: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  endsAt: string | null;
  firstOrderOnly: boolean;
  categoryIds?: string[];
  label?: string;
}

/** Tolerant: the endpoint returns an array; accept { items } too. */
export function normalizeCoupons(res: unknown): AvailableCoupon[] {
  const list = Array.isArray(res) ? res : res && typeof res === 'object' && Array.isArray((res as { items?: unknown }).items) ? (res as { items: unknown[] }).items : [];
  return list.filter((c): c is AvailableCoupon => !!c && typeof c === 'object' && typeof (c as AvailableCoupon).code === 'string');
}

/** "10% off up to ₹200 · on orders above ₹499" — used when the API's label is missing. */
export function describeCoupon(c: Pick<AvailableCoupon, 'type' | 'value' | 'maxDiscountPaise' | 'minOrderPaise'>, fmt: (paise: number) => string): string {
  const head =
    c.type === 'PERCENT'
      ? `${c.value}% off${c.maxDiscountPaise ? ` up to ${fmt(c.maxDiscountPaise)}` : ''}`
      : c.type === 'FLAT'
        ? `${fmt(c.value)} off`
        : 'Free delivery';
  return c.minOrderPaise > 0 ? `${head} on orders above ${fmt(c.minOrderPaise)}` : head;
}
