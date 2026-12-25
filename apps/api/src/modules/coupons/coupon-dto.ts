import type { CouponType, ISODate } from '@rshub/shared';
import type { Prisma } from '../../common/prisma/prisma.service.js';
import { couponLabel, couponStatus, type CouponStatus } from './coupon-rules.js';

/**
 * Response shapes owned by the coupons module (not part of packages/shared). Documented in
 * docs/api/cart-wishlist-coupons.md.
 */

/** GET /coupons/available — public offers widget. `value` is bps for PERCENT, paise for FLAT, 0 for FREE_SHIPPING. */
export interface AvailableCoupon {
  code: string;
  description: string | null;
  type: CouponType;
  value: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  endsAt: ISODate | null;
  firstOrderOnly: boolean;
  /** empty = all categories; otherwise only lines in (descendants of) these categories qualify */
  categoryIds: string[];
  label: string;
}

/** Admin / seller coupon row. */
export interface CouponView {
  id: string;
  code: string;
  description: string | null;
  type: CouponType;
  value: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  startsAt: ISODate | null;
  endsAt: ISODate | null;
  usageLimit: number | null;
  usagePerUser: number;
  /** redemptions counted by order placement (incremented by the orders workstream) */
  usedCount: number;
  /** CouponRedemption rows recorded for this coupon */
  redemptionCount: number;
  firstOrderOnly: boolean;
  categoryIds: string[];
  /** null = platform-funded coupon */
  seller: { id: string; storeName: string } | null;
  isActive: boolean;
  status: CouponStatus;
  label: string;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface CouponRedemptionView {
  id: string;
  orderId: string;
  orderNumber: string;
  user: { id: string; name: string; email: string | null };
  discountPaise: number;
  createdAt: ISODate;
}

/** GET /seller/coupons/:id */
export interface SellerCouponDetail extends CouponView {
  totalDiscountPaise: number;
}

/** GET /admin/coupons/:id */
export interface AdminCouponDetail extends SellerCouponDetail {
  recentRedemptions: CouponRedemptionView[];
}

export const couponInclude = {
  seller: { select: { id: true, storeName: true } },
  _count: { select: { redemptions: true } },
} satisfies Prisma.CouponInclude;

export type CouponRow = Prisma.CouponGetPayload<{ include: typeof couponInclude }>;

export function toCouponView(c: CouponRow, now: Date = new Date()): CouponView {
  return {
    id: c.id,
    code: c.code,
    description: c.description,
    type: c.type,
    value: c.value,
    maxDiscountPaise: c.maxDiscountPaise,
    minOrderPaise: c.minOrderPaise,
    startsAt: c.startsAt?.toISOString() ?? null,
    endsAt: c.endsAt?.toISOString() ?? null,
    usageLimit: c.usageLimit,
    usagePerUser: c.usagePerUser,
    usedCount: c.usedCount,
    redemptionCount: c._count.redemptions,
    firstOrderOnly: c.firstOrderOnly,
    categoryIds: c.categoryIds,
    seller: c.seller ? { id: c.seller.id, storeName: c.seller.storeName } : null,
    isActive: c.isActive,
    status: couponStatus(c, now),
    label: couponLabel(c),
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

export function toAvailableCoupon(c: {
  code: string;
  description: string | null;
  type: CouponType;
  value: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  endsAt: Date | null;
  firstOrderOnly: boolean;
  categoryIds: string[];
}): AvailableCoupon {
  return {
    code: c.code,
    description: c.description,
    type: c.type,
    value: c.value,
    maxDiscountPaise: c.maxDiscountPaise,
    minOrderPaise: c.minOrderPaise,
    endsAt: c.endsAt?.toISOString() ?? null,
    firstOrderOnly: c.firstOrderOnly,
    categoryIds: c.categoryIds,
    label: couponLabel(c),
  };
}

/** Plain snapshot for the audit trail (no relations). */
export function couponAuditSnapshot(c: {
  code: string;
  description: string | null;
  type: CouponType;
  value: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  startsAt: Date | null;
  endsAt: Date | null;
  usageLimit: number | null;
  usagePerUser: number;
  firstOrderOnly: boolean;
  categoryIds: string[];
  sellerId: string | null;
  isActive: boolean;
}) {
  return {
    code: c.code,
    description: c.description,
    type: c.type,
    value: c.value,
    maxDiscountPaise: c.maxDiscountPaise,
    minOrderPaise: c.minOrderPaise,
    startsAt: c.startsAt,
    endsAt: c.endsAt,
    usageLimit: c.usageLimit,
    usagePerUser: c.usagePerUser,
    firstOrderOnly: c.firstOrderOnly,
    categoryIds: c.categoryIds,
    sellerId: c.sellerId,
    isActive: c.isActive,
  };
}
