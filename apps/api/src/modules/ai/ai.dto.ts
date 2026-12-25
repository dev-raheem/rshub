import type { ISODate } from '@rshub/shared';

/**
 * Response shapes of AI endpoints that are not part of packages/shared (documented in docs/api/ai.md).
 * Chat endpoints return the shared `AiChatResponse`; product content returns `AiProductContent`.
 */

export type AiConversationKindView = 'SHOPPING' | 'SUPPORT' | 'ADMIN';

export interface AiConversationSummary {
  id: string;
  kind: AiConversationKindView;
  title: string | null;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface AiConversationMessageView {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: ISODate;
}

export interface AiConversationDetail extends AiConversationSummary {
  messages: AiConversationMessageView[];
}

export type AiPendingActionStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'EXPIRED' | 'FAILED';

export interface AiPendingActionView {
  id: string;
  conversationId: string;
  actionType: 'DEACTIVATE_PRODUCT' | 'ACTIVATE_PRODUCT' | 'TOGGLE_COUPON' | 'ADJUST_STOCK';
  /** server-generated description of exactly what confirming will do */
  summary: string;
  /** resolved, server-verified parameters (ids, current/target values) */
  payload: Record<string, unknown>;
  /** permission the admin must also hold to confirm */
  requiredPermission: string;
  status: AiPendingActionStatus;
  /** execution outcome once decided: { ok: true, ... } or { ok: false, error } */
  result: Record<string, unknown> | null;
  expiresAt: ISODate;
  decidedAt: ISODate | null;
  createdAt: ISODate;
}
