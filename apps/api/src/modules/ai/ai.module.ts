import { Module } from '@nestjs/common';
import { AdminActionsService } from './admin-actions/admin-actions.service.js';
import { AiAdminController } from './ai-admin.controller.js';
import { AiUserThrottlerGuard } from './ai-user-throttler.guard.js';
import { AiController } from './ai.controller.js';
import { AgentRunner } from './agent/agent-runner.js';
import { ConversationService } from './agent/conversation.service.js';
import { UsageLimitsService } from './agent/usage-limits.service.js';
import { AssistantService } from './assistant/assistant.service.js';
import { ProductContentService } from './content/product-content.service.js';
import { aiProviderFactory } from './providers/provider.factory.js';
import { AdminTools } from './tools/admin.tools.js';
import { ShoppingTools } from './tools/shopping.tools.js';
import { SupportTools } from './tools/support.tools.js';

/**
 * AI ecosystem: shopping / support / admin assistants (tool-use agents over a provider
 * abstraction), product-content generator and human-confirmed admin actions.
 * Depends only on global core services (Prisma, Redis, Settings, Audit, DomainEvents, Inventory,
 * Notifications); the provider is injected via the AI_PROVIDER token.
 */
@Module({
  controllers: [AiController, AiAdminController],
  providers: [
    aiProviderFactory,
    AgentRunner,
    ConversationService,
    UsageLimitsService,
    ShoppingTools,
    SupportTools,
    AdminTools,
    AdminActionsService,
    AssistantService,
    ProductContentService,
    AiUserThrottlerGuard,
  ],
})
export class AiModule {}
