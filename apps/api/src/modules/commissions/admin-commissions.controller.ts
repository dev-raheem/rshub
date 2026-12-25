import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { zId } from '@rshub/shared';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators.js';
import { CommissionRulesService } from './commission-rules.service.js';
import {
  commissionListQuerySchema,
  commissionRuleListQuerySchema,
  commissionSummaryQuerySchema,
  createCommissionRuleSchema,
  updateCommissionRuleSchema,
  type CommissionListQuery,
  type CommissionRuleListQuery,
  type CommissionSummaryQuery,
  type CreateCommissionRuleInput,
  type UpdateCommissionRuleInput,
} from './commission-schemas.js';
import { CommissionsService } from './commissions.service.js';

@ApiTags('admin-commissions')
@Controller('admin')
export class AdminCommissionsController {
  constructor(
    private readonly rules: CommissionRulesService,
    private readonly commissions: CommissionsService,
  ) {}

  // ── commission rules ────────────────────────────────────────────────────
  @Get('commission-rules')
  @RequirePermissions('commissions.manage')
  listRules(@Query({ schema: commissionRuleListQuerySchema }) q: CommissionRuleListQuery) {
    return this.rules.list(q);
  }

  @Get('commission-rules/:id')
  @RequirePermissions('commissions.manage')
  getRule(@Param('id', { schema: zId }) id: string) {
    return this.rules.get(id);
  }

  @Post('commission-rules')
  @RequirePermissions('commissions.manage')
  createRule(@CurrentUser() admin: AuthUser, @Body({ schema: createCommissionRuleSchema }) body: CreateCommissionRuleInput) {
    return this.rules.create(admin.id, body);
  }

  @Patch('commission-rules/:id')
  @RequirePermissions('commissions.manage')
  updateRule(
    @CurrentUser() admin: AuthUser,
    @Param('id', { schema: zId }) id: string,
    @Body({ schema: updateCommissionRuleSchema }) body: UpdateCommissionRuleInput,
  ) {
    return this.rules.update(admin.id, id, body);
  }

  /** Deactivates the rule (rules are never hard-deleted). */
  @Delete('commission-rules/:id')
  @RequirePermissions('commissions.manage')
  deactivateRule(@CurrentUser() admin: AuthUser, @Param('id', { schema: zId }) id: string) {
    return this.rules.deactivate(admin.id, id);
  }

  // ── commission lines ────────────────────────────────────────────────────
  @Get('commissions')
  @RequirePermissions('commissions.manage')
  list(@Query({ schema: commissionListQuerySchema }) q: CommissionListQuery) {
    return this.commissions.list(q);
  }

  @Get('commissions/summary')
  @RequirePermissions('commissions.manage')
  summary(@Query({ schema: commissionSummaryQuerySchema }) q: CommissionSummaryQuery) {
    return this.commissions.platformSummary(q);
  }
}
