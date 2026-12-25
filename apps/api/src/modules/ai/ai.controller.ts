import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { aiChatSchema, type AiChatResponse, type AiProductContent, type Paginated } from '@rshub/shared';
import type { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser, OptionalUser, Public } from '../../common/auth/decorators.js';
import { AiUserThrottlerGuard } from './ai-user-throttler.guard.js';
import { CHAT_THROTTLE, CONTENT_THROTTLE } from './ai.constants.js';
import type { AiConversationDetail, AiConversationSummary } from './ai.dto.js';
import { type ConversationsQuery, conversationsQuerySchema, idParamSchema } from './ai.schemas.js';
import { ConversationService } from './agent/conversation.service.js';
import { AssistantService } from './assistant/assistant.service.js';
import { productContentRequestSchema, type ProductContentRequest } from './content/product-content.js';
import { ProductContentService } from './content/product-content.service.js';

type AiChatBody = z.infer<typeof aiChatSchema>;

/** Customer-facing AI: shopping + support assistants, listing-copy generator, conversation history. */
@ApiTags('ai')
@Controller('ai')
@UseGuards(AiUserThrottlerGuard)
export class AiController {
  constructor(
    private readonly assistant: AssistantService,
    private readonly content: ProductContentService,
    private readonly conversations: ConversationService,
  ) {}

  /** Shopping assistant (guests allowed: their conversation id is their handle). */
  @Public()
  @Post('shopping/chat')
  @HttpCode(200)
  @Throttle(CHAT_THROTTLE)
  shoppingChat(@OptionalUser() user: AuthUser | null, @Body({ schema: aiChatSchema }) body: AiChatBody): Promise<AiChatResponse> {
    return this.assistant.chat('SHOPPING', user, body);
  }

  /** Support assistant: only ever sees the caller's own orders. */
  @Post('support/chat')
  @HttpCode(200)
  @Throttle(CHAT_THROTTLE)
  supportChat(@CurrentUser() user: AuthUser, @Body({ schema: aiChatSchema }) body: AiChatBody): Promise<AiChatResponse> {
    return this.assistant.chat('SUPPORT', user, body);
  }

  /** Listing copy for approved sellers / catalog staff. Nothing is saved. */
  @Post('product-content')
  @HttpCode(200)
  @Throttle(CONTENT_THROTTLE)
  productContent(@CurrentUser() user: AuthUser, @Body({ schema: productContentRequestSchema }) body: ProductContentRequest): Promise<AiProductContent> {
    return this.content.generate(user, body);
  }

  @Get('conversations')
  listConversations(@CurrentUser() user: AuthUser, @Query({ schema: conversationsQuerySchema }) q: ConversationsQuery): Promise<Paginated<AiConversationSummary>> {
    return this.conversations.list(user.id, q);
  }

  @Get('conversations/:id')
  conversation(@CurrentUser() user: AuthUser, @Param('id', { schema: idParamSchema }) id: string): Promise<AiConversationDetail> {
    return this.conversations.detail(user.id, id);
  }

  @Delete('conversations/:id')
  @HttpCode(204)
  async deleteConversation(@CurrentUser() user: AuthUser, @Param('id', { schema: idParamSchema }) id: string): Promise<void> {
    await this.conversations.remove(user.id, id);
  }
}
