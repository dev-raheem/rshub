import type { ProductCard } from '@rshub/shared';

/** Pure state helpers for the shopping assistant widget (unit-tested). */
export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  text: string;
  products?: ProductCard[];
}

export const CONVERSATION_KEY = 'rshub_ai_conversation';
export const MESSAGES_KEY = 'rshub_ai_messages';
export const MAX_STORED_MESSAGES = 30;

export const SUGGESTED_PROMPTS = [
  'Best mobile under ₹15,000',
  'Best laptop for students',
  'Gift under ₹1,000',
  'Compare two headphones',
] as const;

/** Friendly copy for API failures of POST /ai/shopping/chat. */
export function aiErrorText(status: number | null, code: string | null, fallback: string): string {
  if (status === 503 || code === 'INTEGRATION_NOT_CONFIGURED') return 'AI assistant is not available right now. Please try again later, or use search to browse products.';
  if (status === 429) return 'You are sending messages a little too quickly. Please wait a moment and try again.';
  if (status === 0) return 'You appear to be offline. Check your connection and try again.';
  return fallback;
}

/** true when the stored conversation is no longer usable (deleted, expired or someone else's). */
export function isStaleConversation(status: number | null): boolean {
  return status === 404 || status === 403;
}

export function restoreMessages(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (m): m is ChatMessage =>
        !!m && typeof m === 'object' && typeof (m as ChatMessage).id === 'string' && typeof (m as ChatMessage).text === 'string' && ['user', 'assistant'].includes((m as ChatMessage).role),
    )
    .slice(-MAX_STORED_MESSAGES);
}
