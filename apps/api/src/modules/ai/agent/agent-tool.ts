import { z } from 'zod';
import type { AiToolDefinition } from '../providers/ai-provider.js';

/** Side effects a tool reports back to the assistant service (never visible to the model). */
export interface ToolEffects {
  /** products surfaced by the tool (e.g. search results), in display order */
  productIds?: string[];
  /** products the user explicitly asked about (details / comparison) */
  focusProductIds?: string[];
  /** AiPendingAction rows created by propose_action */
  pendingActionIds?: string[];
  /** a support ticket was created or already exists for this conversation */
  escalated?: boolean;
}

export interface ToolOutcome {
  /** JSON-serialisable payload handed back to the model */
  data: unknown;
  effects?: ToolEffects;
}

/**
 * A server-side tool. `schema` validates every model-supplied input before `execute` runs; the JSON
 * Schema sent to the provider is derived from it so the two can never drift apart.
 */
export interface AgentTool<C> {
  name: string;
  description: string;
  schema: z.ZodType;
  execute(input: never, ctx: C): Promise<ToolOutcome>;
}

export function defineTool<C, S extends z.ZodType>(tool: {
  name: string;
  description: string;
  schema: S;
  execute: (input: z.output<S>, ctx: C) => Promise<ToolOutcome>;
}): AgentTool<C> {
  return tool as unknown as AgentTool<C>;
}

/** A failure the model should see and can recover from (e.g. "no order with that number"). */
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolError';
  }
}

const definitionCache = new WeakMap<object, AiToolDefinition>();

export function toToolDefinition(tool: AgentTool<unknown>): AiToolDefinition {
  const cached = definitionCache.get(tool);
  if (cached) return cached;
  const { $schema: _ignored, ...schema } = z.toJSONSchema(tool.schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
  if (schema.type === 'object') {
    schema.additionalProperties = false;
    schema.properties ??= {};
  }
  const def: AiToolDefinition = { name: tool.name, description: tool.description, inputSchema: schema };
  definitionCache.set(tool, def);
  return def;
}

/** Human-readable zod issues for an is_error tool result, so the model can correct its call. */
export function describeIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 8)
    .map((i) => `${i.path.length ? i.path.join('.') : '(input)'}: ${i.message}`)
    .join('; ');
}
