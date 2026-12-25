import type { Permission } from '@rshub/shared';
import { z } from 'zod';

export const ACTION_TYPES = ['DEACTIVATE_PRODUCT', 'ACTIVATE_PRODUCT', 'TOGGLE_COUPON', 'ADJUST_STOCK'] as const;
export type AiActionType = (typeof ACTION_TYPES)[number];

/** The admin must ALSO hold this permission to confirm (checked at confirmation time). */
export const ACTION_PERMISSION: Record<AiActionType, Permission> = {
  DEACTIVATE_PRODUCT: 'catalog.manage',
  ACTIVATE_PRODUCT: 'catalog.manage',
  TOGGLE_COUPON: 'coupons.manage',
  ADJUST_STOCK: 'inventory.manage',
};

export const productActionParams = z
  .object({
    productSlug: z.string().trim().min(1).max(120).optional(),
    productId: z.string().trim().min(1).max(64).optional(),
  })
  .refine((v) => !!(v.productSlug || v.productId), { message: 'productSlug is required' });

export const toggleCouponParams = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,32}$/, 'code must be the coupon code (3–32 letters/digits)'),
  isActive: z.boolean(),
});

export const adjustStockParams = z
  .object({
    sku: z.string().trim().min(2).max(64),
    mode: z.enum(['set', 'delta']),
    value: z.number().int().min(-1_000_000).max(1_000_000),
    note: z.string().trim().max(200).optional(),
  })
  .refine((v) => v.mode !== 'set' || v.value >= 0, { message: 'value must be 0 or more when mode is "set"', path: ['value'] })
  .refine((v) => v.mode !== 'delta' || v.value !== 0, { message: 'value must not be 0 when mode is "delta"', path: ['value'] });

export const proposeActionSchema = z.object({
  actionType: z.enum(ACTION_TYPES),
  params: z
    .record(z.string(), z.unknown())
    .describe(
      'DEACTIVATE_PRODUCT / ACTIVATE_PRODUCT: { "productSlug": string }. TOGGLE_COUPON: { "code": string, "isActive": boolean }. ADJUST_STOCK: { "sku": string, "mode": "set" | "delta", "value": integer, "note"?: string } (delta may be negative).',
    ),
  summary: z.string().trim().min(3).max(300).describe('One sentence describing the change, for the admin to review.'),
});
export type ProposeActionInput = z.output<typeof proposeActionSchema>;

// Resolved, server-verified payloads stored on AiPendingAction.payload
export interface ProductActionPayload {
  productId: string;
  slug: string;
  title: string;
  sellerId: string;
  fromStatus: string;
  toStatus: 'ARCHIVED' | 'ACTIVE';
  modelSummary: string;
}
export interface CouponActionPayload {
  couponId: string;
  code: string;
  fromActive: boolean;
  toActive: boolean;
  modelSummary: string;
}
export interface StockActionPayload {
  variantId: string;
  sku: string;
  productId: string;
  productTitle: string;
  sellerId: string;
  mode: 'set' | 'delta';
  value: number;
  stockAtProposal: number;
  projectedStock: number;
  note: string | null;
  modelSummary: string;
}
