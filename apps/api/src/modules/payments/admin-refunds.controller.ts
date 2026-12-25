import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { zId, type Paginated } from '@rshub/shared';
import type { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators.js';
import {
  adminRefundQuerySchema,
  adminRefundSchema,
  markRefundProcessedSchema,
  RefundsService,
  type AdminRefundInput,
  type AdminRefundQuery,
  type AdminRefundView,
} from './refunds.service.js';

/** Finance: refunds list, manual/goodwill refunds, COD bank-transfer confirmations, retries. All audited. */
@ApiTags('admin: refunds')
@Controller('admin')
export class AdminRefundsController {
  constructor(private readonly refunds: RefundsService) {}

  @Get('refunds')
  @RequirePermissions('refunds.manage')
  list(@Query({ schema: adminRefundQuerySchema }) q: AdminRefundQuery): Promise<Paginated<AdminRefundView>> {
    return this.refunds.list(q);
  }

  @Get('refunds/:id')
  @RequirePermissions('refunds.manage')
  view(@Param('id', { schema: zId }) id: string): Promise<AdminRefundView> {
    return this.refunds.view(id);
  }

  @Post('orders/:id/refund')
  @RequirePermissions('refunds.manage')
  create(
    @CurrentUser() admin: AuthUser,
    @Param('id', { schema: zId }) orderId: string,
    @Body({ schema: adminRefundSchema }) body: AdminRefundInput,
  ): Promise<AdminRefundView> {
    return this.refunds.createAdminRefund(orderId, body, admin.id);
  }

  @Post('refunds/:id/mark-processed')
  @HttpCode(200)
  @RequirePermissions('refunds.manage')
  markProcessed(
    @CurrentUser() admin: AuthUser,
    @Param('id', { schema: zId }) id: string,
    @Body({ schema: markRefundProcessedSchema }) body: z.infer<typeof markRefundProcessedSchema>,
  ): Promise<AdminRefundView> {
    return this.refunds.markProcessed(id, body.reference, admin.id);
  }

  @Post('refunds/:id/retry')
  @HttpCode(200)
  @RequirePermissions('refunds.manage')
  retry(@CurrentUser() admin: AuthUser, @Param('id', { schema: zId }) id: string): Promise<AdminRefundView> {
    return this.refunds.retry(id, admin.id);
  }
}
