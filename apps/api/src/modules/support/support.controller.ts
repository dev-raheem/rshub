import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { supportTicketSchema, zId } from '@rshub/shared';
import type { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators.js';
import { SupportService } from './support.service.js';
import {
  adminTicketsQuerySchema,
  type AdminTicketsQuery,
  adminTicketUpdateSchema,
  type AdminTicketUpdateInput,
  messageSchema,
  type MessageInput,
  myTicketsQuerySchema,
  type MyTicketsQuery,
} from './support.schemas.js';

@ApiTags('support')
@Controller('support/tickets')
export class SupportController {
  constructor(private readonly support: SupportService) {}

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  create(@CurrentUser() user: AuthUser, @Body({ schema: supportTicketSchema }) body: z.infer<typeof supportTicketSchema>) {
    return this.support.create(user, body);
  }

  @Get()
  list(@CurrentUser() user: AuthUser, @Query({ schema: myTicketsQuerySchema }) q: MyTicketsQuery) {
    return this.support.list(user, q);
  }

  @Get(':id')
  detail(@CurrentUser() user: AuthUser, @Param('id', { schema: zId }) id: string) {
    return this.support.detail(user, id);
  }

  @Post(':id/messages')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  reply(@CurrentUser() user: AuthUser, @Param('id', { schema: zId }) id: string, @Body({ schema: messageSchema }) body: MessageInput) {
    return this.support.reply(user, id, body.body);
  }
}

@ApiTags('admin: support')
@Controller('admin/support/tickets')
export class AdminSupportController {
  constructor(private readonly support: SupportService) {}

  @Get()
  @RequirePermissions('support.manage')
  list(@CurrentUser() actor: AuthUser, @Query({ schema: adminTicketsQuerySchema }) q: AdminTicketsQuery) {
    return this.support.adminList(actor, q);
  }

  @Get(':id')
  @RequirePermissions('support.manage')
  detail(@Param('id', { schema: zId }) id: string) {
    return this.support.adminDetail(id);
  }

  @Post(':id/messages')
  @RequirePermissions('support.manage')
  reply(@CurrentUser() actor: AuthUser, @Param('id', { schema: zId }) id: string, @Body({ schema: messageSchema }) body: MessageInput) {
    return this.support.adminReply(actor, id, body.body);
  }

  @Patch(':id')
  @RequirePermissions('support.manage')
  update(@CurrentUser() actor: AuthUser, @Param('id', { schema: zId }) id: string, @Body({ schema: adminTicketUpdateSchema }) body: AdminTicketUpdateInput) {
    return this.support.adminUpdate(actor, id, body);
  }
}
