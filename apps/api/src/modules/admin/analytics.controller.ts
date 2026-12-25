import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { RequirePermissions } from '../../common/auth/decorators.js';
import { AnalyticsService } from './analytics.service.js';
import { resolveRange, zIstDate } from './ist-dates.js';

const rangeQuery = z.object({ from: zIstDate.optional(), to: zIstDate.optional() });
const salesQuery = rangeQuery.extend({ granularity: z.enum(['day', 'month']).default('day') });
const topQuery = rangeQuery.extend({ limit: z.coerce.number().int().min(1).max(50).default(10) });

type RangeQuery = z.infer<typeof rangeQuery>;
type SalesQuery = z.infer<typeof salesQuery>;
type TopQuery = z.infer<typeof topQuery>;

/** Longest series we return: one year of days or ten years of months. */
const MAX_BUCKETS = { day: 366, month: 120 } as const;
/** Upper bound for aggregate (non-series) reports. */
const MAX_REPORT_DAYS = 3660;

@ApiTags('admin: analytics')
@Controller('admin/analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('overview')
  @RequirePermissions('analytics.read')
  overview() {
    return this.analytics.overview();
  }

  @Get('sales')
  @RequirePermissions('analytics.read')
  async sales(@Query({ schema: salesQuery }) q: SalesQuery) {
    const range = resolveRange(q, { granularity: q.granularity, maxBuckets: MAX_BUCKETS[q.granularity] });
    return { ...range, granularity: q.granularity, series: await this.analytics.sales(range, q.granularity) };
  }

  @Get('top-products')
  @RequirePermissions('analytics.read')
  async topProducts(@Query({ schema: topQuery }) q: TopQuery) {
    const range = resolveRange(q, { maxBuckets: MAX_REPORT_DAYS });
    return { ...range, items: await this.analytics.topProducts(range, q.limit) };
  }

  @Get('top-sellers')
  @RequirePermissions('analytics.read')
  async topSellers(@Query({ schema: topQuery }) q: TopQuery) {
    const range = resolveRange(q, { maxBuckets: MAX_REPORT_DAYS });
    return { ...range, items: await this.analytics.topSellers(range, q.limit) };
  }

  @Get('orders-by-status')
  @RequirePermissions('analytics.read')
  async ordersByStatus(@Query({ schema: rangeQuery }) q: RangeQuery) {
    const range = resolveRange(q, { maxBuckets: MAX_REPORT_DAYS });
    return { ...range, items: await this.analytics.ordersByStatus(range) };
  }

  @Get('payment-methods')
  @RequirePermissions('analytics.read')
  async paymentMethods(@Query({ schema: rangeQuery }) q: RangeQuery) {
    const range = resolveRange(q, { maxBuckets: MAX_REPORT_DAYS });
    return { ...range, items: await this.analytics.paymentMethods(range) };
  }

  @Get('categories')
  @RequirePermissions('analytics.read')
  async categories(@Query({ schema: rangeQuery }) q: RangeQuery) {
    const range = resolveRange(q, { maxBuckets: MAX_REPORT_DAYS });
    return { ...range, items: await this.analytics.categories(range) };
  }
}
