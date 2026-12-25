import { formatINR, type CouponType } from '@rshub/shared';
import type { Prisma } from '../../common/prisma/prisma.service.js';

/**
 * Lifecycle status shown in the admin / seller coupon lists. Exactly one applies, in this precedence:
 * EXPIRED (end date passed) → INACTIVE (deactivated) → EXHAUSTED (usage limit reached) →
 * UPCOMING (start date in the future) → ACTIVE.
 */
export type CouponStatus = 'ACTIVE' | 'UPCOMING' | 'EXPIRED' | 'INACTIVE' | 'EXHAUSTED';
export const COUPON_STATUS_FILTERS = [
  'active',
  'upcoming',
  'expired',
  'inactive',
  'exhausted',
] as const;
export type CouponStatusFilter = (typeof COUPON_STATUS_FILTERS)[number];

export interface CouponStatusFields {
  isActive: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
  usageLimit: number | null;
  usedCount: number;
}

export function couponStatus(c: CouponStatusFields, now: Date = new Date()): CouponStatus {
  if (c.endsAt && c.endsAt < now) return 'EXPIRED';
  if (!c.isActive) return 'INACTIVE';
  if (c.usageLimit != null && c.usedCount >= c.usageLimit) return 'EXHAUSTED';
  if (c.startsAt && c.startsAt > now) return 'UPCOMING';
  return 'ACTIVE';
}

/**
 * Prisma filter matching exactly the rows for which `couponStatus()` returns the given status.
 * `usageLimitRef` is `prisma.coupon.fields.usageLimit` (column-to-column comparison).
 */
export function couponStatusWhere(
  status: CouponStatusFilter,
  now: Date,
  usageLimitRef: Prisma.IntFieldRefInput<'Coupon'>,
): Prisma.CouponWhereInput {
  const notExpired: Prisma.CouponWhereInput = { OR: [{ endsAt: null }, { endsAt: { gte: now } }] };
  const exhausted: Prisma.CouponWhereInput = {
    usageLimit: { not: null },
    usedCount: { gte: usageLimitRef },
  };
  const notExhausted: Prisma.CouponWhereInput = {
    OR: [{ usageLimit: null }, { usedCount: { lt: usageLimitRef } }],
  };
  switch (status) {
    case 'expired':
      return { endsAt: { lt: now } };
    case 'inactive':
      return { AND: [{ isActive: false }, notExpired] };
    case 'exhausted':
      return { AND: [{ isActive: true }, notExpired, exhausted] };
    case 'upcoming':
      return { AND: [{ isActive: true }, notExpired, notExhausted, { startsAt: { gt: now } }] };
    case 'active':
      return {
        AND: [
          { isActive: true },
          notExpired,
          notExhausted,
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        ],
      };
  }
}

/** Short human label for offer widgets, e.g. "10% off up to ₹100 on orders of ₹499 or more". */
export function couponLabel(c: {
  type: CouponType;
  value: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
}): string {
  let head: string;
  if (c.type === 'PERCENT') {
    head = `${c.value / 100}% off`;
    if (c.maxDiscountPaise != null) head += ` up to ${formatINR(c.maxDiscountPaise)}`;
  } else if (c.type === 'FLAT') {
    head = `${formatINR(c.value)} off`;
  } else {
    head = 'Free delivery';
  }
  return c.minOrderPaise > 0 ? `${head} on orders of ${formatINR(c.minOrderPaise)} or more` : head;
}
