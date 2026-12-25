import { couponUpsertSchema, zId, type CouponUpsertInput } from '@rshub/shared';
import { z } from 'zod';
import { pageQuerySchema } from '../../common/http/pagination.js';
import { COUPON_STATUS_FILTERS } from './coupon-rules.js';

const base = couponUpsertSchema.shape;

/**
 * Date input for request bodies: an ISO-8601 string (or epoch milliseconds) coerced to a Date.
 *
 * The shared schema uses `z.coerce.date()`, whose *input* type is Date. @nestjs/swagger cannot express
 * that in OpenAPI and aborts document generation (every non-production boot, including e2e tests).
 * Piping a string/number into the same coercion validates identically while documenting as a string.
 */
/** Dates outside this window are almost certainly typos and overflow PostgreSQL `timestamp` (500). */
const MIN_DATE_MS = Date.UTC(2000, 0, 1);
const MAX_DATE_MS = Date.UTC(2100, 0, 1);

export const zDateInput = z
  .union([z.string().trim().min(1).max(40), z.number().int()])
  .pipe(z.coerce.date())
  .refine((d) => d.getTime() >= MIN_DATE_MS && d.getTime() < MAX_DATE_MS, {
    message: 'Enter a date between the years 2000 and 2099',
  });

/**
 * Upper bounds for the integer columns (PostgreSQL `integer`). The shared schema only sets minimums, so
 * an oversized number used to reach the database and fail with a 500 instead of a 400.
 */
const zValue = base.value.max(2_000_000_000);
const zUsageLimit = z.number().int().min(1).max(1_000_000_000);
const zUsagePerUser = z.number().int().min(1).max(10_000);

/**
 * POST body (admin + seller create). The first stage only exists so the body can be documented; the
 * result is then validated by the shared couponUpsertSchema itself (defaults, percent range, end after
 * start), so the API contract stays exactly the shared one.
 */
const couponCreateFields = z.object({
  ...base,
  value: zValue,
  usageLimit: zUsageLimit.optional().nullable(),
  usagePerUser: zUsagePerUser.default(1),
  startsAt: zDateInput.optional().nullable(),
  endsAt: zDateInput.optional().nullable(),
});
export const couponCreateSchema = couponCreateFields.pipe(
  // runtime-compatible (the shared schema accepts everything the first stage outputs); the cast only
  // bridges zod's strict input/output typing of defaults and coerced dates
  couponUpsertSchema as unknown as z.ZodType<
    CouponUpsertInput,
    z.output<typeof couponCreateFields>
  >,
);

/**
 * PATCH body: every couponUpsertSchema field optional and WITHOUT defaults (so omitted fields keep
 * their stored value). The merged result is re-validated against the full couponUpsertSchema, which
 * enforces the cross-field rules (percent range, end after start).
 */
export const couponPatchSchema = z.object({
  code: base.code.optional(),
  description: base.description,
  type: base.type.optional(),
  value: zValue.optional(),
  maxDiscountPaise: base.maxDiscountPaise,
  minOrderPaise: base.minOrderPaise.unwrap().optional(),
  startsAt: zDateInput.optional().nullable(),
  endsAt: zDateInput.optional().nullable(),
  usageLimit: zUsageLimit.optional().nullable(),
  usagePerUser: zUsagePerUser.optional(),
  firstOrderOnly: base.firstOrderOnly.unwrap().optional(),
  categoryIds: base.categoryIds.unwrap().optional(),
  sellerId: base.sellerId,
  isActive: base.isActive.unwrap().optional(),
});
export type CouponPatchInput = z.infer<typeof couponPatchSchema>;

export const sellerCouponListSchema = pageQuerySchema.extend({
  search: z.string().trim().max(64).optional(),
  status: z.enum(COUPON_STATUS_FILTERS).optional(),
});
export type SellerCouponListQuery = z.infer<typeof sellerCouponListSchema>;

export const adminCouponListSchema = sellerCouponListSchema.extend({
  /** platform = sellerId null, seller = seller-funded */
  scope: z.enum(['platform', 'seller']).optional(),
  sellerId: zId.optional(),
});
export type AdminCouponListQuery = z.infer<typeof adminCouponListSchema>;
