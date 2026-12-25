import { cartMergeSchema } from '@rshub/shared';
import { z } from 'zod';

/** POST /cart/preview — a guest (localStorage) cart, optionally with a coupon code to preview. */
export const cartPreviewSchema = cartMergeSchema.extend({
  couponCode: z.string().trim().toUpperCase().max(32).optional().nullable(),
});
export type CartPreviewInput = z.infer<typeof cartPreviewSchema>;
