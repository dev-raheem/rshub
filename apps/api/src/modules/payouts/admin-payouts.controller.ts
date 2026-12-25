import { Body, Controller, Get, Header, HttpCode, Param, Post, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { zId } from '@rshub/shared';
import type { Response } from 'express';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators.js';
import {
  cancelPayoutSchema,
  createPayoutSchema,
  eligibleQuerySchema,
  markPaidSchema,
  payoutListQuerySchema,
  type CancelPayoutInput,
  type CreatePayoutInput,
  type EligibleQuery,
  type MarkPaidInput,
  type PayoutListQuery,
} from './payout-schemas.js';
import { PayoutsService } from './payouts.service.js';

@ApiTags('admin-payouts')
@Controller('admin/payouts')
export class AdminPayoutsController {
  constructor(private readonly payouts: PayoutsService) {}

  /** Per-seller totals of ELIGIBLE settlement lines (what can be paid now). */
  @Get('eligible')
  @RequirePermissions('payouts.read')
  eligible(@Query({ schema: eligibleQuerySchema }) q: EligibleQuery) {
    return this.payouts.eligible(q);
  }

  @Get()
  @RequirePermissions('payouts.read')
  list(@Query({ schema: payoutListQuerySchema }) q: PayoutListQuery) {
    return this.payouts.adminList(q);
  }

  @Get(':id')
  @RequirePermissions('payouts.read')
  detail(@Param('id', { schema: zId }) id: string) {
    return this.payouts.adminDetail(id);
  }

  @Get(':id/export.csv')
  @RequirePermissions('payouts.read')
  async export(@CurrentUser() admin: AuthUser, @Param('id', { schema: zId }) id: string, @Res({ passthrough: true }) res: Response) {
    const { filename, csv } = await this.payouts.exportCsv(id, admin.id);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    return csv;
  }

  /** Maker: claims the seller's ELIGIBLE lines into a new PENDING_APPROVAL payout. */
  @Post()
  @RequirePermissions('payouts.create')
  create(@CurrentUser() admin: AuthUser, @Body({ schema: createPayoutSchema }) body: CreatePayoutInput) {
    return this.payouts.create(admin.id, body);
  }

  /** Checker: must be a different user than the creator. */
  @Post(':id/approve')
  @RequirePermissions('payouts.approve')
  @HttpCode(200)
  approve(@CurrentUser() admin: AuthUser, @Param('id', { schema: zId }) id: string) {
    return this.payouts.approve(id, admin.id);
  }

  /** Full bank account number for executing an APPROVED payout's transfer (audit-logged). */
  @Post(':id/bank-details')
  @RequirePermissions('payouts.approve')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  bankDetails(@CurrentUser() admin: AuthUser, @Param('id', { schema: zId }) id: string) {
    return this.payouts.revealBank(id, admin.id);
  }

  @Post(':id/mark-paid')
  @RequirePermissions('payouts.approve')
  @HttpCode(200)
  markPaid(@CurrentUser() admin: AuthUser, @Param('id', { schema: zId }) id: string, @Body({ schema: markPaidSchema }) body: MarkPaidInput) {
    return this.payouts.markPaid(id, admin.id, body);
  }

  @Post(':id/cancel')
  @RequirePermissions('payouts.create')
  @HttpCode(200)
  cancel(@CurrentUser() admin: AuthUser, @Param('id', { schema: zId }) id: string, @Body({ schema: cancelPayoutSchema }) body: CancelPayoutInput) {
    return this.payouts.cancel(id, admin.id, body);
  }
}
