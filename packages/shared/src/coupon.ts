import { applyBps } from './money.js';

export type CouponType = 'PERCENT' | 'FLAT' | 'FREE_SHIPPING';

/** The subset of a Coupon row needed to evaluate it. `value` = bps for PERCENT, paise for FLAT. */
export interface CouponRule {
  code: string;
  type: CouponType;
  value: number;
  maxDiscountPaise?: number | null;
  minOrderPaise?: number | null;
  startsAt?: Date | string | null;
  endsAt?: Date | string | null;
  isActive: boolean;
  usageLimit?: number | null;
  usedCount?: number;
  usagePerUser?: number | null;
  firstOrderOnly?: boolean;
  /** Restrict to these category ids (a line matches if any id in its categoryPath is listed). */
  categoryIds?: string[] | null;
  /** Restrict to a single seller (seller-funded coupon). */
  sellerId?: string | null;
}

export interface CouponLine {
  key: string;
  lineTotalPaise: number;
  categoryPath: string[];
  sellerId: string;
}

export interface CouponContext {
  lines: CouponLine[];
  now?: Date;
  /** How many times this user has already redeemed this coupon. */
  userRedemptions?: number;
  /** Whether this would be the user's first (non-cancelled) order. */
  isFirstOrder?: boolean;
}

export type CouponResult =
  | {
      ok: true;
      discountPaise: number;
      freeShipping: boolean;
      eligibleSubtotalPaise: number;
      /** discount allocated per line key (sums to discountPaise) */
      allocation: Record<string, number>;
    }
  | { ok: false; reason: CouponRejection; message: string };

export type CouponRejection =
  | 'INACTIVE'
  | 'NOT_STARTED'
  | 'EXPIRED'
  | 'USAGE_LIMIT_REACHED'
  | 'USER_LIMIT_REACHED'
  | 'FIRST_ORDER_ONLY'
  | 'NOT_APPLICABLE'
  | 'MIN_ORDER_NOT_MET';

const fail = (reason: CouponRejection, message: string): CouponResult => ({
  ok: false,
  reason,
  message,
});

/** Pure coupon evaluation. The server is the only authority; clients may preview with the same code. */
export function evaluateCoupon(coupon: CouponRule, ctx: CouponContext): CouponResult {
  const now = ctx.now ?? new Date();
  if (!coupon.isActive) return fail('INACTIVE', 'This coupon is not active.');
  if (coupon.startsAt && new Date(coupon.startsAt) > now)
    return fail('NOT_STARTED', 'This coupon is not valid yet.');
  if (coupon.endsAt && new Date(coupon.endsAt) < now)
    return fail('EXPIRED', 'This coupon has expired.');
  if (coupon.usageLimit != null && (coupon.usedCount ?? 0) >= coupon.usageLimit)
    return fail('USAGE_LIMIT_REACHED', 'This coupon has reached its usage limit.');
  if (coupon.usagePerUser != null && (ctx.userRedemptions ?? 0) >= coupon.usagePerUser)
    return fail('USER_LIMIT_REACHED', 'You have already used this coupon.');
  if (coupon.firstOrderOnly && ctx.isFirstOrder === false)
    return fail('FIRST_ORDER_ONLY', 'This coupon is valid on your first order only.');

  const scoped = coupon.categoryIds && coupon.categoryIds.length > 0;
  const eligible = ctx.lines.filter((l) => {
    if (coupon.sellerId && l.sellerId !== coupon.sellerId) return false;
    if (scoped && !l.categoryPath.some((c) => coupon.categoryIds!.includes(c))) return false;
    return true;
  });
  if (eligible.length === 0)
    return fail('NOT_APPLICABLE', 'This coupon does not apply to the items in your cart.');

  const eligibleSubtotal = eligible.reduce((s, l) => s + l.lineTotalPaise, 0);
  const min = coupon.minOrderPaise ?? 0;
  if (eligibleSubtotal < min) {
    return fail(
      'MIN_ORDER_NOT_MET',
      `Add items worth ₹${Math.ceil((min - eligibleSubtotal) / 100)} more to use this coupon.`,
    );
  }

  let discount = 0;
  if (coupon.type === 'PERCENT') discount = applyBps(eligibleSubtotal, coupon.value);
  else if (coupon.type === 'FLAT') discount = coupon.value;
  if (coupon.maxDiscountPaise != null && coupon.maxDiscountPaise >= 0)
    discount = Math.min(discount, coupon.maxDiscountPaise);
  discount = Math.max(0, Math.min(discount, eligibleSubtotal));

  return {
    ok: true,
    discountPaise: discount,
    freeShipping: coupon.type === 'FREE_SHIPPING',
    eligibleSubtotalPaise: eligibleSubtotal,
    allocation: allocateProportionally(
      discount,
      eligible.map((l) => ({ key: l.key, weight: l.lineTotalPaise })),
    ),
  };
}

/**
 * Split `amount` across items proportionally to weight using the largest-remainder method so the
 * parts are integers that always sum exactly to `amount`.
 */
export function allocateProportionally(
  amount: number,
  items: { key: string; weight: number }[],
): Record<string, number> {
  const out: Record<string, number> = {};
  const totalWeight = items.reduce((s, i) => s + i.weight, 0);
  if (amount <= 0 || totalWeight <= 0) {
    for (const i of items) out[i.key] = 0;
    return out;
  }
  const raw = items.map((i) => {
    const exact = (amount * i.weight) / totalWeight;
    return { key: i.key, floor: Math.floor(exact), frac: exact - Math.floor(exact) };
  });
  let remainder = amount - raw.reduce((s, r) => s + r.floor, 0);
  raw
    .slice()
    .sort((a, b) => b.frac - a.frac)
    .forEach((r) => {
      if (remainder > 0) {
        r.floor += 1;
        remainder -= 1;
      }
    });
  for (const r of raw) out[r.key] = r.floor;
  return out;
}
