import { zId } from '@rshub/shared';
import { z } from 'zod';
import { pageQuerySchema } from '../../common/http/pagination.js';

/** Zod schemas for AI endpoint queries/params (chat bodies use the shared `aiChatSchema`). */
export const idParamSchema = zId;

export const conversationsQuerySchema = pageQuerySchema.extend({
  kind: z.enum(['SHOPPING', 'SUPPORT', 'ADMIN']).optional(),
});
export type ConversationsQuery = z.infer<typeof conversationsQuerySchema>;

export const actionsQuerySchema = pageQuerySchema.extend({
  status: z.enum(['PENDING', 'CONFIRMED', 'REJECTED', 'EXPIRED', 'FAILED']).optional(),
});
export type ActionsQuery = z.infer<typeof actionsQuerySchema>;
