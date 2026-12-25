import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentSellerId, RequireSeller } from '../../common/auth/decorators.js';
import { dateRangeQuerySchema } from '../commissions/finance-utils.js';
import { SellerAnalyticsService } from './seller-analytics.service.js';

@ApiTags('seller-dashboard')
@Controller('seller')
@RequireSeller()
export class SellerDashboardController {
  constructor(private readonly analytics: SellerAnalyticsService) {}

  @Get('dashboard')
  dashboard(@CurrentSellerId() sellerId: string) {
    return this.analytics.dashboard(sellerId);
  }

  /** `?from=YYYY-MM-DD&to=YYYY-MM-DD` (IST, inclusive; default last 30 days; max 366 days). */
  @Get('analytics')
  analyticsReport(@CurrentSellerId() sellerId: string, @Query({ schema: dateRangeQuerySchema }) q: z.infer<typeof dateRangeQuerySchema>) {
    return this.analytics.analytics(sellerId, q);
  }
}
