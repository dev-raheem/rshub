import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentSellerId, RequireSeller } from '../../common/auth/decorators.js';
import { commissionListQuerySchema, commissionReportQuerySchema, type CommissionListQuery, type CommissionReportQuery } from './commission-schemas.js';
import { CommissionsService } from './commissions.service.js';

@ApiTags('seller-finance')
@Controller('seller')
@RequireSeller()
export class SellerCommissionsController {
  constructor(private readonly commissions: CommissionsService) {}

  /** The caller's own settlement lines (any `sellerId` query parameter is ignored). */
  @Get('commissions')
  list(@CurrentSellerId() sellerId: string, @Query({ schema: commissionListQuerySchema }) q: CommissionListQuery) {
    return this.commissions.list(q, { sellerId });
  }

  /** Aggregate statement for a date range; `?format=csv` downloads line items + totals. */
  @Get('commission-report')
  async report(
    @CurrentSellerId() sellerId: string,
    @Query({ schema: commissionReportQuerySchema }) q: CommissionReportQuery,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (q.format === 'csv') {
      const { filename, csv } = await this.commissions.sellerReportCsv(sellerId, q);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'private, no-store');
      return csv;
    }
    return this.commissions.sellerReport(sellerId, q);
  }
}
