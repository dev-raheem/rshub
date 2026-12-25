import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { aiChatSchema, type AiChatResponse, type Paginated } from '@rshub/shared';
import type { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators.js';
import { AdminActionsService } from './admin-actions/admin-actions.service.js';
import { AiUserThrottlerGuard } from './ai-user-throttler.guard.js';
import { ACTION_THROTTLE, CHAT_THROTTLE } from './ai.constants.js';
import type { AiPendingActionView } from './ai.dto.js';
import { type ActionsQuery, actionsQuerySchema, idParamSchema } from './ai.schemas.js';
import { AssistantService } from './assistant/assistant.service.js';

/**
 * Admin assistant. Tools are read-only; sensitive changes are only ever PROPOSED by the model and
 * executed here on explicit confirmation by the proposing admin (who must also hold the underlying
 * permission).
 */
@ApiTags('ai-admin')
@Controller('ai/admin')
@UseGuards(AiUserThrottlerGuard)
export class AiAdminController {
  constructor(
    private readonly assistant: AssistantService,
    private readonly actions: AdminActionsService,
  ) {}

  @Post('chat')
  @HttpCode(200)
  @Throttle(CHAT_THROTTLE)
  @RequirePermissions('ai.admin')
  chat(@CurrentUser() admin: AuthUser, @Body({ schema: aiChatSchema }) body: z.infer<typeof aiChatSchema>): Promise<AiChatResponse> {
    return this.assistant.chat('ADMIN', admin, body);
  }

  @Get('actions')
  @RequirePermissions('ai.admin')
  listActions(@CurrentUser() admin: AuthUser, @Query({ schema: actionsQuerySchema }) q: ActionsQuery): Promise<Paginated<AiPendingActionView>> {
    return this.actions.list(admin, q);
  }

  @Post('actions/:id/confirm')
  @HttpCode(200)
  @Throttle(ACTION_THROTTLE)
  @RequirePermissions('ai.admin')
  confirm(@CurrentUser() admin: AuthUser, @Param('id', { schema: idParamSchema }) id: string): Promise<AiPendingActionView> {
    return this.actions.confirm(admin, id);
  }

  @Post('actions/:id/reject')
  @HttpCode(200)
  @Throttle(ACTION_THROTTLE)
  @RequirePermissions('ai.admin')
  reject(@CurrentUser() admin: AuthUser, @Param('id', { schema: idParamSchema }) id: string): Promise<AiPendingActionView> {
    return this.actions.reject(admin, id);
  }
}
