import { kycDocTypeSchema, sellerRegisterSchema, zId } from '@rshub/shared';
import { z } from 'zod';
import { pageQuerySchema } from '../../common/http/pagination.js';

/** PATCH /seller/bank and PATCH /admin/sellers/:id/bank use the bank object of sellerRegisterSchema. */
export const sellerBankSchema = sellerRegisterSchema.shape.bank;
export type SellerBankInput = z.infer<typeof sellerBankSchema>;

export const adminBankUpdateSchema = sellerBankSchema.extend({
  /** how finance verified the change (e.g. "Cancelled cheque verified on call with seller") */
  note: z.string().trim().min(3).max(500),
});
export type AdminBankUpdateInput = z.infer<typeof adminBankUpdateSchema>;

export const KYC_MIME_TYPES = ['application/pdf', 'image/webp', 'image/jpeg', 'image/png'] as const;

export const addDocumentSchema = z.object({
  type: kycDocTypeSchema,
  /** storage key returned by POST /uploads/kyc — must start with `kyc/<your sellerId>/` */
  key: z.string().trim().min(5).max(400),
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.enum(KYC_MIME_TYPES),
  sizeBytes: z.number().int().min(1).max(10 * 1024 * 1024),
});
export type AddDocumentInput = z.infer<typeof addDocumentSchema>;

export const sellerStatusSchema = z.enum(['DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'SUSPENDED']);

export const adminSellerListQuerySchema = pageQuerySchema.extend({
  status: sellerStatusSchema.optional(),
  search: z.string().trim().min(1).max(100).optional(),
});
export type AdminSellerListQuery = z.infer<typeof adminSellerListQuerySchema>;

export const documentReviewSchema = z
  .object({
    status: z.enum(['APPROVED', 'REJECTED']),
    note: z.string().trim().max(500).optional(),
  })
  .refine((v) => v.status !== 'REJECTED' || (v.note && v.note.length >= 3), {
    message: 'Add a note telling the seller why the document was rejected',
    path: ['note'],
  });
export type DocumentReviewInput = z.infer<typeof documentReviewSchema>;

export const revealSchema = z.object({
  field: z.enum(['pan', 'bankAccount']),
  /** optional justification stored in the audit log */
  reason: z.string().trim().max(300).optional(),
});
export type RevealInput = z.infer<typeof revealSchema>;

export const reasonSchema = z.object({ reason: z.string().trim().min(3).max(500) });
export type ReasonInput = z.infer<typeof reasonSchema>;

export const sellerDocParamsSchema = z.object({ id: zId, docId: zId });
