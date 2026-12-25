/**
 * Provider abstraction for LLM chat with tool use. The AgentRunner, prompts and tools only ever talk
 * to this interface, so tests can inject a scripted fake (see test/helpers/ai.ts) and a different
 * vendor could be added without touching the assistants.
 *
 * "Provider-native" blocks are opaque to everything except the provider that produced them: the
 * runner stores them verbatim in AiMessage.blocks and replays them unchanged on later turns.
 */

/** Injection token. Resolves to an AiProvider, or null when AI is not configured on this server. */
export const AI_PROVIDER = Symbol('AI_PROVIDER');

export type AiEffort = 'low' | 'medium' | 'high';

/** A message in provider-native form, ready to be replayed. */
export interface AiTurnMessage {
  role: 'user' | 'assistant';
  /** plain text (user turns) or provider-native content blocks */
  content: string | unknown[];
}

export interface AiToolDefinition {
  name: string;
  description: string;
  /** JSON Schema (draft 2020-12) of the tool input */
  inputSchema: Record<string, unknown>;
}

export interface AiChatRequest {
  /** concrete model id, e.g. AppConfig.env.AI_MODEL */
  model: string;
  /** static system prompt (kept byte-identical across turns so cached prefixes and thinking replay stay valid) */
  system: string;
  messages: AiTurnMessage[];
  tools: AiToolDefinition[];
  /** 'none' forbids tool calls for this request (used on the last loop iteration) */
  toolChoice?: 'auto' | 'none';
  maxTokens: number;
  effort?: AiEffort;
  /** when set, the reply text must be JSON matching this schema (structured output) */
  outputSchema?: Record<string, unknown>;
  /** opaque end-user identifier for provider-side abuse detection (never PII) */
  endUserId?: string;
}

export interface AiToolCall {
  id: string;
  name: string;
  input: unknown;
}

export type AiStopReason = 'end_turn' | 'tool_use' | 'max_tokens' | 'refusal' | 'pause_turn' | 'other';

export interface AiChatResult {
  /** concatenated text blocks of the reply */
  text: string;
  toolCalls: AiToolCall[];
  stopReason: AiStopReason;
  usage: { inputTokens: number; outputTokens: number };
  /** provider-native assistant content blocks, stored and replayed verbatim */
  blocks: unknown[];
  /** model that actually served the request (may differ after a server-side fallback) */
  model: string;
}

export interface AiToolResult {
  toolCallId: string;
  /** JSON string (or plain text) handed back to the model */
  content: string;
  isError: boolean;
}

export interface AiProvider {
  readonly name: string;
  chat(request: AiChatRequest): Promise<AiChatResult>;
  /** provider-native content of the user turn that carries tool results */
  toolResultBlocks(results: AiToolResult[]): unknown[];
}
