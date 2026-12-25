import { reviewSchema, zId, zImageUrl } from '@rshub/shared';
import { z } from 'zod';
import { pageQuerySchema } from '../../common/http/pagination.js';
import { REVIEW_SORTS } from './review-rules.js';

export const productReviewsQuerySchema = pageQuerySchema.extend({
  sort: z.enum(REVIEW_SORTS).default('recent'),
  rating: z.coerce.number().int().min(1).max(5).optional(),
});
export type ProductReviewsQuery = z.infer<typeof productReviewsQuerySchema>;

/**
 * PATCH /reviews/:id — every field optional and WITHOUT defaults (reviewSchema defaults `images`
 * to [] which would wipe images on a partial update). `null` clears title/body.
 */
export const reviewUpdateSchema = z
  .object({
    rating: reviewSchema.shape.rating.optional(),
    title: z.string().trim().max(120).nullable().optional(),
    body: z.string().trim().max(4000).nullable().optional(),
    images: z.array(zImageUrl).max(5).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Nothing to update');
export type ReviewUpdateInput = z.infer<typeof reviewUpdateSchema>;

export const adminReviewsQuerySchema = pageQuerySchema.extend({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional(),
  productId: zId.optional(),
  userId: zId.optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  sort: z.enum(['newest', 'oldest']).default('newest'),
});
export type AdminReviewsQuery = z.infer<typeof adminReviewsQuerySchema>;

export const rejectReviewSchema = z.object({
  reason: z.string().trim().min(3, 'Give a reason (at least 3 characters)').max(500),
});
