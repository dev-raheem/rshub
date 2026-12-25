/** Error codes specific to the AI module (returned in ApiErrorBody.code). */
export const AiErrorCode = {
  /** provider down / rate limited / rejected the request (503 or 502) */
  AI_UNAVAILABLE: 'AI_UNAVAILABLE',
  /** per-user (or per-IP for guests) daily message cap reached (429) */
  AI_DAILY_LIMIT: 'AI_DAILY_LIMIT',
  /** another message in the same conversation is still being processed (409) */
  AI_CONVERSATION_BUSY: 'AI_CONVERSATION_BUSY',
  /** the model returned output that does not match the required structure (502) */
  AI_BAD_OUTPUT: 'AI_BAD_OUTPUT',
  /** the model declined to produce content for this input (422) */
  AI_REFUSED: 'AI_REFUSED',
  /** pending admin action is no longer PENDING (409) */
  AI_ACTION_NOT_PENDING: 'AI_ACTION_NOT_PENDING',
  /** pending admin action expired before confirmation (409) */
  AI_ACTION_EXPIRED: 'AI_ACTION_EXPIRED',
} as const;

export type AiAssistantKind = 'SHOPPING' | 'SUPPORT' | 'ADMIN';
export type AiUsageBucket = AiAssistantKind | 'CONTENT';

/** Tool-use loop: at most this many model calls per user message. */
export const MAX_AGENT_ITERATIONS = 6;
/** Context window replayed to the model: roughly the last N stored messages, cut at a user turn. */
export const MAX_CONTEXT_MESSAGES = 20;
/** Upper bound on one serialized tool result handed back to the model. */
export const MAX_TOOL_RESULT_CHARS = 16_000;
/** Pending admin actions must be confirmed within this window. */
export const PENDING_ACTION_TTL_MS = 15 * 60_000;
/** Conversation turn lock (prevents interleaved concurrent turns). */
export const CONVERSATION_LOCK_MS = 300_000;

/** Daily message caps (IST calendar day). Guests are keyed by client IP. */
export const DAILY_CAPS: Record<AiUsageBucket, { user: number; guest: number }> = {
  SHOPPING: { user: 100, guest: 40 },
  SUPPORT: { user: 50, guest: 0 },
  ADMIN: { user: 300, guest: 0 },
  CONTENT: { user: 100, guest: 0 },
};

/** Per-minute HTTP throttles (per user/IP via @nestjs/throttler). */
export const CHAT_THROTTLE = { default: { limit: 20, ttl: 60_000 } };
export const CONTENT_THROTTLE = { default: { limit: 10, ttl: 60_000 } };
export const ACTION_THROTTLE = { default: { limit: 30, ttl: 60_000 } };

export const CHAT_MAX_TOKENS = 16_000;
export const CONTENT_MAX_TOKENS = 8_000;

export const REFUSAL_REPLY =
  "Sorry, I can't help with that request. I can help you find products, compare options or answer questions about your orders.";
export const LOOP_LIMIT_REPLY =
  "Sorry, I couldn't finish looking that up. Could you rephrase or narrow down your question?";
export const TRUNCATED_REPLY = 'Sorry, my answer was cut short. Could you ask again, perhaps a little more specifically?';
