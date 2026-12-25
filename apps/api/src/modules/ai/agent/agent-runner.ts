import { Injectable, Logger } from '@nestjs/common';
import { HttpException } from '@nestjs/common';
import {
  LOOP_LIMIT_REPLY,
  MAX_AGENT_ITERATIONS,
  MAX_TOOL_RESULT_CHARS,
  REFUSAL_REPLY,
  TRUNCATED_REPLY,
} from '../ai.constants.js';
import type {
  AiEffort,
  AiProvider,
  AiStopReason,
  AiToolResult,
  AiTurnMessage,
} from '../providers/ai-provider.js';
import { type AgentTool, describeIssues, type ToolEffects, ToolError, toToolDefinition } from './agent-tool.js';

/** A message produced during a turn, in the shape persisted to AiMessage. */
export interface TurnMessage {
  role: 'USER' | 'ASSISTANT' | 'TOOL';
  /** USER/ASSISTANT: display text ('' for intermediate tool-calling steps); TOOL: JSON tool log */
  content: string;
  /** provider-native blocks for replay (null for plain-text user turns) */
  blocks: unknown[] | null;
  tokensIn?: number;
  tokensOut?: number;
}

export interface ToolLogEntry {
  toolCallId: string;
  name: string;
  input: unknown;
  isError: boolean;
  output: unknown;
}

export interface AgentRunInput<C> {
  provider: AiProvider;
  model: string;
  system: string;
  tools: AgentTool<C>[];
  /** replay window (provider-native), must start with a user turn or be empty */
  history: AiTurnMessage[];
  userText: string;
  ctx: C;
  maxTokens: number;
  effort: AiEffort;
  endUserId?: string;
  maxIterations?: number;
}

export interface AgentRunResult {
  reply: string;
  messages: TurnMessage[];
  effects: Required<ToolEffects>;
  toolLog: ToolLogEntry[];
  iterations: number;
  stopReason: AiStopReason;
  usage: { inputTokens: number; outputTokens: number };
}

/**
 * Executes the tool-use loop: call the model → validate + execute every requested tool server-side →
 * feed results back, until the model answers in text or the iteration budget runs out (the final
 * iteration is sent with tool_choice "none", so the model must answer). Every tool_use gets exactly
 * one tool_result, so the persisted history always replays cleanly.
 */
@Injectable()
export class AgentRunner {
  private readonly logger = new Logger(AgentRunner.name);

  async run<C>(input: AgentRunInput<C>): Promise<AgentRunResult> {
    const maxIterations = input.maxIterations ?? MAX_AGENT_ITERATIONS;
    const toolsByName = new Map(input.tools.map((t) => [t.name, t]));
    const toolDefs = input.tools.map((t) => toToolDefinition(t as AgentTool<unknown>));
    const conversation: AiTurnMessage[] = [...input.history, { role: 'user', content: input.userText }];
    const messages: TurnMessage[] = [{ role: 'USER', content: input.userText, blocks: null }];
    const effects: Required<ToolEffects> = { productIds: [], focusProductIds: [], pendingActionIds: [], escalated: false };
    const toolLog: ToolLogEntry[] = [];
    const usage = { inputTokens: 0, outputTokens: 0 };

    for (let i = 0; i < maxIterations; i++) {
      const isLast = i === maxIterations - 1;
      const res = await input.provider.chat({
        model: input.model,
        system: input.system,
        messages: conversation,
        tools: toolDefs,
        toolChoice: isLast ? 'none' : 'auto',
        maxTokens: input.maxTokens,
        effort: input.effort,
        endUserId: input.endUserId,
      });
      usage.inputTokens += res.usage.inputTokens;
      usage.outputTokens += res.usage.outputTokens;
      const tokens = { tokensIn: res.usage.inputTokens, tokensOut: res.usage.outputTokens };

      if (res.stopReason === 'refusal') {
        // the refused content is not replayed; a plain assistant text keeps the history valid
        messages.push({ role: 'ASSISTANT', content: REFUSAL_REPLY, blocks: [{ type: 'text', text: REFUSAL_REPLY }], ...tokens });
        return { reply: REFUSAL_REPLY, messages, effects, toolLog, iterations: i + 1, stopReason: 'refusal', usage };
      }

      if (res.stopReason === 'pause_turn') {
        conversation.push({ role: 'assistant', content: res.blocks });
        messages.push({ role: 'ASSISTANT', content: '', blocks: res.blocks, ...tokens });
        continue;
      }

      const wantsTools = res.toolCalls.length > 0 && res.stopReason === 'tool_use';
      if (!wantsTools) {
        if (res.toolCalls.length > 0) {
          // tool input cut off (max_tokens) — never run it; replay only the text
          const text = res.text || TRUNCATED_REPLY;
          messages.push({ role: 'ASSISTANT', content: text, blocks: [{ type: 'text', text }], ...tokens });
          return { reply: text, messages, effects, toolLog, iterations: i + 1, stopReason: res.stopReason, usage };
        }
        const reply = res.text || (res.stopReason === 'max_tokens' ? TRUNCATED_REPLY : LOOP_LIMIT_REPLY);
        messages.push({ role: 'ASSISTANT', content: reply, blocks: res.blocks.length ? res.blocks : [{ type: 'text', text: reply }], ...tokens });
        return { reply, messages, effects, toolLog, iterations: i + 1, stopReason: res.stopReason, usage };
      }

      // execute requested tools (sequentially: some have side effects, e.g. propose_action)
      const results: AiToolResult[] = [];
      const turnLog: ToolLogEntry[] = [];
      for (const call of res.toolCalls) {
        const entry = isLast
          ? { isError: true, output: { error: 'Tool budget for this message is exhausted. Answer with what you already know.' } }
          : await this.executeTool(toolsByName, call.name, call.input, input.ctx, effects);
        const log: ToolLogEntry = { toolCallId: call.id, name: call.name, input: call.input, ...entry };
        turnLog.push(log);
        results.push({ toolCallId: call.id, content: serializeToolOutput(entry.output), isError: entry.isError });
      }
      toolLog.push(...turnLog);
      const resultBlocks = input.provider.toolResultBlocks(results);
      conversation.push({ role: 'assistant', content: res.blocks });
      conversation.push({ role: 'user', content: resultBlocks });
      messages.push({ role: 'ASSISTANT', content: isLast ? res.text || LOOP_LIMIT_REPLY : '', blocks: res.blocks, ...tokens });
      messages.push({ role: 'TOOL', content: JSON.stringify(turnLog), blocks: resultBlocks });
      if (isLast) {
        // provider ignored tool_choice "none": close the turn with the results recorded above
        return { reply: res.text || LOOP_LIMIT_REPLY, messages, effects, toolLog, iterations: i + 1, stopReason: 'tool_use', usage };
      }
    }
    // only reachable when every iteration was a pause_turn
    messages.push({ role: 'ASSISTANT', content: LOOP_LIMIT_REPLY, blocks: [{ type: 'text', text: LOOP_LIMIT_REPLY }] });
    return { reply: LOOP_LIMIT_REPLY, messages, effects, toolLog, iterations: maxIterations, stopReason: 'other', usage };
  }

  private async executeTool<C>(
    tools: Map<string, AgentTool<C>>,
    name: string,
    rawInput: unknown,
    ctx: C,
    effects: Required<ToolEffects>,
  ): Promise<{ isError: boolean; output: unknown }> {
    const tool = tools.get(name) ?? findCaseInsensitive(tools, name);
    if (!tool) {
      return { isError: true, output: { error: `Unknown tool "${name}". Available tools: ${[...tools.keys()].join(', ')}.` } };
    }
    const parsed = tool.schema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return { isError: true, output: { error: `Invalid input for ${tool.name}: ${describeIssues(parsed.error)}` } };
    }
    try {
      const outcome = await tool.execute(parsed.data as never, ctx);
      const e = outcome.effects;
      if (e?.productIds) effects.productIds.push(...e.productIds);
      if (e?.focusProductIds) effects.focusProductIds.push(...e.focusProductIds);
      if (e?.pendingActionIds) effects.pendingActionIds.push(...e.pendingActionIds);
      if (e?.escalated) effects.escalated = true;
      return { isError: false, output: outcome.data };
    } catch (err) {
      if (err instanceof ToolError) return { isError: true, output: { error: err.message } };
      if (err instanceof HttpException && err.getStatus() < 500) {
        const body = err.getResponse() as { message?: unknown };
        return { isError: true, output: { error: typeof body?.message === 'string' ? body.message : err.message } };
      }
      this.logger.error(`Tool ${tool.name} failed: ${(err as Error).message}`, (err as Error).stack);
      return { isError: true, output: { error: 'This lookup failed due to a temporary problem. Try again or continue without it.' } };
    }
  }
}

function findCaseInsensitive<C>(tools: Map<string, AgentTool<C>>, name: string): AgentTool<C> | undefined {
  const lower = String(name).toLowerCase();
  const matches = [...tools.values()].filter((t) => t.name.toLowerCase() === lower);
  return matches.length === 1 ? matches[0] : undefined;
}

export function serializeToolOutput(output: unknown): string {
  const json = JSON.stringify(output ?? null);
  if (json.length <= MAX_TOOL_RESULT_CHARS) return json;
  return JSON.stringify({
    truncated: true,
    note: 'Result was too large and has been shortened. Narrow the query for complete data.',
    partial: json.slice(0, MAX_TOOL_RESULT_CHARS - 200),
  });
}
