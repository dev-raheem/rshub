import { Inject, Injectable, Optional } from '@nestjs/common';
import type { AiChatResponse, ProductCard } from '@rshub/shared';
import type { AuthUser } from '../../../common/auth/auth-context.js';
import { AppException } from '../../../common/errors/app-exception.js';
import { PrismaService } from '../../../common/prisma/prisma.service.js';
import { SettingsService } from '../../../common/settings/settings.service.js';
import { AppConfig } from '../../../config/app-config.js';
import { productCardSelect, publicProductWhere, toProductCard } from '../../catalog/product-card.js';
import { referencedProducts } from '../ai-format.js';
import { type AiAssistantKind, CHAT_MAX_TOKENS } from '../ai.constants.js';
import { AgentRunner } from '../agent/agent-runner.js';
import type { AgentTool } from '../agent/agent-tool.js';
import { ConversationService } from '../agent/conversation.service.js';
import { UsageLimitsService } from '../agent/usage-limits.service.js';
import { ADMIN_SYSTEM_PROMPT, SHOPPING_SYSTEM_PROMPT, SUPPORT_SYSTEM_PROMPT } from '../prompts.js';
import { AI_PROVIDER, type AiEffort, type AiProvider } from '../providers/ai-provider.js';
import { AdminTools } from '../tools/admin.tools.js';
import { ShoppingTools } from '../tools/shopping.tools.js';
import { SupportTools } from '../tools/support.tools.js';
import type { AssistantContext } from '../tools/tool-context.js';

/** Max product cards returned with one reply. */
const MAX_CARDS = 10;

interface AssistantProfile {
  system: string;
  tools: AgentTool<AssistantContext>[];
  model: string;
  effort: AiEffort;
}

/**
 * Orchestrates one chat turn for the shopping, support and admin assistants:
 * configuration check → daily cap → conversation ownership → per-conversation lock → bounded
 * history → agent tool loop → atomic persistence → response with live product cards / pending
 * actions / escalation flag.
 */
@Injectable()
export class AssistantService {
  constructor(
    @Optional() @Inject(AI_PROVIDER) private readonly provider: AiProvider | null,
    private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly runner: AgentRunner,
    private readonly conversations: ConversationService,
    private readonly usage: UsageLimitsService,
    private readonly shoppingTools: ShoppingTools,
    private readonly supportTools: SupportTools,
    private readonly adminTools: AdminTools,
  ) {}

  /** The configured provider, or 503 INTEGRATION_NOT_CONFIGURED. */
  requireProvider(): AiProvider {
    if (!this.provider) throw AppException.notConfigured('AI assistant');
    return this.provider;
  }

  private profile(kind: AiAssistantKind): AssistantProfile {
    const model = this.config.env.AI_MODEL;
    switch (kind) {
      case 'SHOPPING':
        return { system: SHOPPING_SYSTEM_PROMPT, tools: this.shoppingTools.tools, model, effort: 'low' };
      case 'SUPPORT':
        return { system: SUPPORT_SYSTEM_PROMPT, tools: this.supportTools.tools, model, effort: 'low' };
      case 'ADMIN':
        return { system: ADMIN_SYSTEM_PROMPT, tools: this.adminTools.tools, model, effort: 'medium' };
    }
  }

  async chat(kind: AiAssistantKind, user: AuthUser | null, body: { message: string; conversationId?: string }): Promise<AiChatResponse> {
    const provider = this.requireProvider();
    if (kind !== 'SHOPPING' && !user) throw AppException.unauthenticated();
    const userId = user?.id ?? null;

    await this.usage.consume(kind, userId);
    const conv = await this.conversations.resolve(kind, body.conversationId, userId, body.message);
    try {
      return await this.conversations.withLock(conv.id, async () => {
        const profile = this.profile(kind);
        const history = conv.isNew ? [] : await this.conversations.loadWindow(conv.id);
        const ctx: AssistantContext = { kind, conversationId: conv.id, user };
        const run = await this.runner.run({
          provider,
          model: profile.model,
          system: profile.system,
          tools: profile.tools,
          history,
          userText: body.message,
          ctx,
          maxTokens: CHAT_MAX_TOKENS,
          effort: profile.effort,
          endUserId: userId ?? undefined,
        });
        await this.conversations.persistTurn(conv.id, run.messages);

        const response: AiChatResponse = { conversationId: conv.id, reply: run.reply, products: [] };
        if (kind === 'SHOPPING') {
          response.products = await this.productsForReply(run.reply, run.effects.productIds, run.effects.focusProductIds);
        }
        if (kind === 'SUPPORT') response.escalationSuggested = run.effects.escalated;
        if (kind === 'ADMIN') response.pendingActions = await this.pendingActionsFor(user!.id, run.effects.pendingActionIds);
        return response;
      });
    } catch (err) {
      // a brand-new conversation whose first turn failed leaves nothing behind
      if (conv.isNew) await this.conversations.discard(conv.id).catch(() => undefined);
      throw err;
    }
  }

  /**
   * Cards for the products the reply talks about, re-read from the database (live price, stock and
   * visibility). Falls back to the products the user explicitly asked about (details/compare).
   */
  async productsForReply(reply: string, surfacedIds: string[], focusIds: string[]): Promise<ProductCard[]> {
    const ids = [...new Set([...focusIds, ...surfacedIds])];
    if (ids.length === 0) return [];
    const [rows, pricing] = await Promise.all([
      this.prisma.product.findMany({ where: { ...publicProductWhere, id: { in: ids } }, select: productCardSelect }),
      this.settings.pricingSettings(),
    ]);
    const cards = rows.map((r) => toProductCard(r, { freeShippingThresholdPaise: pricing.freeShippingThresholdPaise }));
    const mentioned = referencedProducts(reply, cards);
    if (mentioned.length > 0) return mentioned.slice(0, MAX_CARDS);
    const byId = new Map(cards.map((c) => [c.id, c]));
    return [...new Set(focusIds)]
      .map((id) => byId.get(id))
      .filter((c): c is ProductCard => !!c)
      .slice(0, MAX_CARDS);
  }

  private async pendingActionsFor(userId: string, ids: string[]): Promise<NonNullable<AiChatResponse['pendingActions']>> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.aiPendingAction.findMany({
      where: { id: { in: ids }, userId, status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      select: { id: true, summary: true, actionType: true, expiresAt: true },
    });
    return rows.map((r) => ({ id: r.id, summary: r.summary, actionType: r.actionType, expiresAt: r.expiresAt.toISOString() }));
  }
}
