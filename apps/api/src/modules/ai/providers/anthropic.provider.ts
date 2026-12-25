import { Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { AppException } from '../../../common/errors/app-exception.js';
import type { AppConfig } from '../../../config/app-config.js';
import { AiErrorCode } from '../ai.constants.js';
import type {
  AiChatRequest,
  AiChatResult,
  AiProvider,
  AiStopReason,
  AiToolCall,
  AiToolResult,
} from './ai-provider.js';

type BetaParams = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
type BetaMessage = Anthropic.Beta.Messages.BetaMessage;

/**
 * - thinking-binding-controls: the conversation window is bounded (oldest messages fall out), which is
 *   a history edit; `drop_block` makes the API drop thinking blocks that no longer match their prefix
 *   instead of failing the request.
 * - server-side-fallback: on a policy decline the API retries on the model's default fallback.
 *   `fallbacks: "default"` is a no-op on models that don't support fallbacks.
 */
const BETAS: Anthropic.Beta.AnthropicBeta[] = ['thinking-binding-controls-2026-08-01', 'server-side-fallback-2026-07-01'];

/** Minimal surface of the SDK client used here (lets unit tests pass a stub). */
export interface AnthropicMessagesClient {
  beta: { messages: { create(params: BetaParams): PromiseLike<BetaMessage> } };
}

/**
 * Claude via the official Anthropic SDK (Messages API, manual tool loop driven by AgentRunner).
 * Adaptive thinking (the only mode on current models) with explicit effort; thinking blocks come
 * back with `display: "omitted"` (signature only) and are replayed verbatim by the runner.
 */
export class AnthropicProvider implements AiProvider {
  readonly name = 'anthropic';
  private readonly logger = new Logger(AnthropicProvider.name);
  private readonly client: AnthropicMessagesClient;

  constructor(config: AppConfig, client?: AnthropicMessagesClient) {
    this.client =
      client ??
      (new Anthropic({
        apiKey: config.env.ANTHROPIC_API_KEY,
        timeout: 90_000,
        maxRetries: 2,
      }) as unknown as AnthropicMessagesClient);
  }

  buildParams(req: AiChatRequest): BetaParams {
    const params: BetaParams = {
      model: req.model,
      max_tokens: req.maxTokens,
      system: [{ type: 'text', text: req.system }],
      messages: req.messages as Anthropic.Beta.Messages.BetaMessageParam[],
      thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
      output_config: {
        effort: req.effort ?? 'low',
        ...(req.outputSchema ? { format: { type: 'json_schema', schema: req.outputSchema } } : {}),
      },
      // caches tools + system + conversation prefix across the iterations of one tool loop and across turns
      cache_control: { type: 'ephemeral' },
      betas: BETAS,
      fallbacks: 'default',
    };
    if (req.tools.length > 0) {
      params.tools = req.tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.inputSchema as Anthropic.Beta.Messages.BetaTool.InputSchema,
      }));
      params.tool_choice = { type: req.toolChoice ?? 'auto' };
    }
    if (req.endUserId) params.metadata = { user_id: req.endUserId };
    return params;
  }

  async chat(req: AiChatRequest): Promise<AiChatResult> {
    let message: BetaMessage;
    try {
      message = await this.client.beta.messages.create(this.buildParams(req));
    } catch (err) {
      throw this.mapError(err);
    }
    return AnthropicProvider.normalize(message);
  }

  static normalize(message: BetaMessage): AiChatResult {
    const texts: string[] = [];
    const toolCalls: AiToolCall[] = [];
    for (const block of message.content) {
      if (block.type === 'text') texts.push(block.text);
      else if (block.type === 'tool_use') toolCalls.push({ id: block.id, name: block.name, input: block.input });
    }
    const u = message.usage;
    return {
      text: texts.join('').trim(),
      toolCalls,
      stopReason: mapStopReason(message.stop_reason),
      usage: {
        inputTokens: (u?.input_tokens ?? 0) + (u?.cache_creation_input_tokens ?? 0) + (u?.cache_read_input_tokens ?? 0),
        outputTokens: u?.output_tokens ?? 0,
      },
      // stored verbatim (thinking signatures, fallback blocks, tool_use) for faithful replay
      blocks: JSON.parse(JSON.stringify(message.content)) as unknown[],
      model: message.model,
    };
  }

  toolResultBlocks(results: AiToolResult[]): unknown[] {
    return results.map(
      (r): Anthropic.Beta.Messages.BetaToolResultBlockParam => ({
        type: 'tool_result',
        tool_use_id: r.toolCallId,
        content: r.content,
        ...(r.isError ? { is_error: true } : {}),
      }),
    );
  }

  private mapError(err: unknown): AppException {
    // most specific first; never leak provider error bodies to clients
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
      this.logger.error(`Anthropic credentials rejected: ${err.message}`);
      return AppException.notConfigured('AI assistant');
    }
    if (err instanceof Anthropic.RateLimitError) {
      this.logger.warn(`Anthropic rate limited: ${err.message}`);
      return new AppException(503, AiErrorCode.AI_UNAVAILABLE, 'The assistant is very busy right now. Please try again in a minute.');
    }
    if (err instanceof Anthropic.BadRequestError) {
      this.logger.error(`Anthropic rejected the request: ${err.message}`);
      return new AppException(502, AiErrorCode.AI_UNAVAILABLE, 'The assistant could not process this request. Please try again.');
    }
    if (err instanceof Anthropic.APIConnectionError) {
      this.logger.error(`Anthropic connection failed: ${err.message}`);
      return new AppException(503, AiErrorCode.AI_UNAVAILABLE, 'The assistant is temporarily unavailable. Please try again shortly.');
    }
    if (err instanceof Anthropic.APIError) {
      this.logger.error(`Anthropic API error ${String(err.status)}: ${err.message}`);
      return new AppException(503, AiErrorCode.AI_UNAVAILABLE, 'The assistant is temporarily unavailable. Please try again shortly.');
    }
    this.logger.error(`Anthropic call failed: ${(err as Error)?.message ?? String(err)}`);
    return new AppException(503, AiErrorCode.AI_UNAVAILABLE, 'The assistant is temporarily unavailable. Please try again shortly.');
  }
}

function mapStopReason(reason: string | null | undefined): AiStopReason {
  switch (reason) {
    case 'end_turn':
    case 'stop_sequence':
      return 'end_turn';
    case 'tool_use':
      return 'tool_use';
    case 'max_tokens':
    case 'model_context_window_exceeded':
      return 'max_tokens';
    case 'refusal':
      return 'refusal';
    case 'pause_turn':
      return 'pause_turn';
    default:
      return 'other';
  }
}
