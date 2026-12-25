import { zId } from '@rshub/shared';
import { z } from 'zod';
import { pageQuerySchema } from '../../common/http/pagination.js';
import { zIstDate } from '../commissions/finance-utils.js';

export const payoutStatusSchema = z.enum(['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'PAID', 'CANCELLED']);

export const createPayoutSchema = z.object({
  sellerId: zId,
  /** include only lines that became eligible on or before this IST date (inclusive) */
  upToDate: zIstDate.optional(),
  /** claim exactly these ELIGIBLE commission lines (all-or-nothing) */
  commissionIds: z.array(zId).min(1).max(5000).optional(),
  notes: z.string().trim().max(1000).optional(),
});
export type CreatePayoutInput = z.infer<typeof createPayoutSchema>;

const MAX_CLOCK_SKEW_MS = 5 * 60_000;

export const markPaidSchema = z.object({
  /** bank UTR / NEFT / IMPS / RTGS transaction reference */
  utrReference: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{6,40}$/, 'Enter the bank UTR / transaction reference (6–40 letters or digits)'),
  /** when the transfer was made (ISO-8601); defaults to now; cannot be in the future */
  paidAt: z.coerce
    .date()
    .refine((d) => d.getTime() <= Date.now() + MAX_CLOCK_SKEW_MS, 'paidAt cannot be in the future')
    .optional(),
});
export type MarkPaidInput = z.infer<typeof markPaidSchema>;

export const cancelPayoutSchema = z.object({ reason: z.string().trim().min(3).max(500) });
export type CancelPayoutInput = z.infer<typeof cancelPayoutSchema>;

export const payoutListQuerySchema = pageQuerySchema
  .extend({
    status: payoutStatusSchema.optional(),
    sellerId: zId.optional(),
    /** payout reference (exact or prefix), e.g. PO-202612 */
    reference: z.string().trim().toUpperCase().max(40).optional(),
    from: zIstDate.optional(),
    to: zIstDate.optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: '`from` must be on or before `to`', path: ['from'] });
export type PayoutListQuery = z.infer<typeof payoutListQuerySchema>;

export const sellerPayoutListQuerySchema = pageQuerySchema.extend({ status: payoutStatusSchema.optional() });
export type SellerPayoutListQuery = z.infer<typeof sellerPayoutListQuerySchema>;

export const eligibleQuerySchema = pageQuerySchema;
export type EligibleQuery = z.infer<typeof eligibleQuerySchema>;
