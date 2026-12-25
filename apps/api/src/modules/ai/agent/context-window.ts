import { MAX_CONTEXT_MESSAGES } from '../ai.constants.js';
import type { AiTurnMessage } from '../providers/ai-provider.js';

export interface StoredAiMessage {
  role: 'USER' | 'ASSISTANT' | 'TOOL';
  content: string;
  blocks: unknown;
}

function isBlockArray(v: unknown): v is Record<string, unknown>[] {
  return Array.isArray(v) && v.length > 0 && v.every((b) => typeof b === 'object' && b !== null);
}

function hasToolUse(blocks: unknown): boolean {
  return isBlockArray(blocks) && blocks.some((b) => b.type === 'tool_use');
}

/**
 * Builds the bounded replay window from stored messages (chronological order):
 *  - keeps roughly the last `max` messages, starting at a USER turn so no tool_result is orphaned;
 *  - replays ASSISTANT/TOOL rows with their provider-native blocks, verbatim;
 *  - defensively degrades an assistant tool_use that has no following tool result to plain text.
 */
export function buildReplayWindow(rows: StoredAiMessage[], max = MAX_CONTEXT_MESSAGES): AiTurnMessage[] {
  let window = rows.slice(-max);
  const firstUser = window.findIndex((m) => m.role === 'USER');
  window = firstUser < 0 ? [] : window.slice(firstUser);

  const out: AiTurnMessage[] = [];
  for (let i = 0; i < window.length; i++) {
    const m = window[i]!;
    if (m.role === 'USER') {
      if (m.content.trim()) out.push({ role: 'user', content: m.content });
      continue;
    }
    if (m.role === 'TOOL') {
      if (isBlockArray(m.blocks)) out.push({ role: 'user', content: m.blocks });
      continue;
    }
    // ASSISTANT
    const next = window[i + 1];
    if (hasToolUse(m.blocks) && !(next?.role === 'TOOL' && isBlockArray(next.blocks))) {
      if (m.content.trim()) out.push({ role: 'assistant', content: m.content });
      continue;
    }
    if (isBlockArray(m.blocks)) out.push({ role: 'assistant', content: m.blocks });
    else if (m.content.trim()) out.push({ role: 'assistant', content: m.content });
  }
  return out;
}
