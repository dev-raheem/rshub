import { ORDER_STATUSES, paymentMethodSchema, zId, zPincode } from '@rshub/shared';
import { z } from 'zod';
import { pageQuerySchema } from '../../common/http/pagination.js';
import { dateBound } from '../invoices/query-dates.js';

export const orderStatusSchema = z.enum(ORDER_STATUSES);
const optionalText = (max: number) => z.string().trim().min(1).max(max).optional();
const boolQuery = z.enum(['true', 'false']).transform((v) => v === 'true');

export const shipmentIdParam = zId;

export const sellerOrdersQuerySchema = pageQuerySchema.extend({
  status: orderStatusSchema.optional(),
  /** order number (partial match) */
  q: optionalText(40),
  slaBreached: boolQuery.optional(),
});
export type SellerOrdersQuery = z.infer<typeof sellerOrdersQuerySchema>;

export const packSchema = z.object({
  weightGrams: z.number().int().min(1).max(100_000),
  lengthCm: z.number().min(0.5).max(300).optional(),
  breadthCm: z.number().min(0.5).max(300).optional(),
  heightCm: z.number().min(0.5).max(300).optional(),
});
export type PackInput = z.infer<typeof packSchema>;

export const shipSchema = z.object({
  /** required for MANUAL shipping */
  courierName: z.string().trim().min(2).max(80).optional(),
  /** required for MANUAL shipping */
  awbCode: z.string().trim().min(4).max(40).regex(/^[A-Za-z0-9-]+$/, 'AWB may only contain letters, digits and hyphens').optional(),
  trackingUrl: z.url({ protocol: /^https?$/ }).max(2048).optional(),
  /** optional overrides of the packed weight/dimensions (Shiprocket booking) */
  weightGrams: z.number().int().min(1).max(100_000).optional(),
  lengthCm: z.number().min(0.5).max(300).optional(),
  breadthCm: z.number().min(0.5).max(300).optional(),
  heightCm: z.number().min(0.5).max(300).optional(),
});
export type ShipInput = z.infer<typeof shipSchema>;

export const sellerStatusSchema = z.object({
  to: z.enum(['OUT_FOR_DELIVERY', 'DELIVERED']),
  note: optionalText(300),
  location: optionalText(120),
});
export type SellerStatusInput = z.infer<typeof sellerStatusSchema>;

export const cancelShipmentSchema = z.object({ reason: z.string().trim().min(3).max(300) });

export const adminOrdersQuerySchema = pageQuerySchema.extend({
  status: orderStatusSchema.optional(),
  paymentMethod: paymentMethodSchema.optional(),
  paymentStatus: z.enum(['PENDING', 'CREATED', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED']).optional(),
  /** placed on/after (YYYY-MM-DD = start of that IST day, or ISO date-time) */
  from: dateBound('start').optional(),
  /** placed on/before (YYYY-MM-DD = end of that IST day, or ISO date-time) */
  to: dateBound('end').optional(),
  sellerId: zId.optional(),
  /** order number, customer email or phone (partial match) */
  q: optionalText(120),
});
export type AdminOrdersQuery = z.infer<typeof adminOrdersQuerySchema>;

export const adminShipmentsQuerySchema = pageQuerySchema.extend({
  status: orderStatusSchema.optional(),
  provider: z.enum(['MANUAL', 'SHIPROCKET']).optional(),
  sellerId: zId.optional(),
  overdue: boolQuery.optional(),
  /** order number or AWB (partial match) */
  q: optionalText(60),
});
export type AdminShipmentsQuery = z.infer<typeof adminShipmentsQuerySchema>;

export const adminStatusSchema = z.object({
  to: z.enum(['PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']),
  note: optionalText(300),
  location: optionalText(120),
  /** used when moving to PACKED */
  weightGrams: z.number().int().min(1).max(100_000).optional(),
  /** optional courier details when moving to SHIPPED */
  courierName: z.string().trim().min(2).max(80).optional(),
  awbCode: z.string().trim().min(4).max(40).regex(/^[A-Za-z0-9-]+$/).optional(),
  trackingUrl: z.url({ protocol: /^https?$/ }).max(2048).optional(),
});
export type AdminStatusInput = z.infer<typeof adminStatusSchema>;

export const adminCancelSchema = z.object({
  reason: z.string().trim().min(3).max(300),
  itemIds: z.array(zId).min(1).max(50).optional(),
});
export type AdminCancelInput = z.infer<typeof adminCancelSchema>;

export const serviceabilityQuerySchema = z.object({
  pincode: zPincode,
  productId: zId.optional(),
});

const scanSchema = z
  .object({
    date: z.string().nullish(),
    status: z.string().nullish(),
    activity: z.string().nullish(),
    location: z.string().nullish(),
    'sr-status-label': z.string().nullish(),
  })
  .loose();

const stringish = z.union([z.string(), z.number()]).transform((v) => String(v).trim());

/** Shiprocket order-tracking webhook payload (only the fields we use are validated). */
export const shiprocketWebhookSchema = z
  .object({
    awb: stringish.pipe(z.string().min(1).max(64)),
    current_status: z.string().trim().min(1).max(100),
    current_timestamp: stringish.optional(),
    courier_name: z.string().nullish(),
    etd: z.string().nullish(),
    shipment_status: z.string().nullish(),
    scans: z.array(scanSchema).max(500).optional().default([]),
  })
  .loose();
export type ShiprocketWebhookPayload = z.infer<typeof shiprocketWebhookSchema>;
