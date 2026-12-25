import { Body, Controller, Get, Header, HttpCode, Post, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { newsletterSchema } from '@rshub/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { Public, RequirePermissions } from '../../common/auth/decorators.js';
import { pageQuerySchema } from '../../common/http/pagination.js';
import { istDate } from '../admin/ist-dates.js';
import { NewsletterService } from './newsletter.service.js';

const subscribeSchema = newsletterSchema.extend({
  /** shared zEmail validates before trimming, so trim surrounding whitespace first (pasted addresses) */
  email: z.preprocess((v) => (typeof v === 'string' ? v.trim() : v), newsletterSchema.shape.email),
  /** where the form was shown, e.g. "footer", "app-home" */
  source: z.string().trim().min(1).max(40).regex(/^[a-z0-9_-]+$/i, 'Use letters, digits, - or _').optional(),
});

const filterSchema = z.object({
  q: z.string().trim().min(1).max(254).optional(),
  status: z.enum(['subscribed', 'unsubscribed']).optional(),
});
const listSchema = pageQuerySchema.extend(filterSchema.shape);

@ApiTags('newsletter')
@Controller()
export class NewsletterController {
  constructor(private readonly newsletter: NewsletterService) {}

  /** Idempotent: subscribing an address twice is a no-op success. Rate limited to 5/min per client. */
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('newsletter')
  @HttpCode(200)
  subscribe(@Body({ schema: subscribeSchema }) body: z.infer<typeof subscribeSchema>) {
    return this.newsletter.subscribe(body.email, body.source ?? null);
  }

  @Get('admin/newsletter')
  @RequirePermissions('cms.manage')
  list(@Query({ schema: listSchema }) q: z.infer<typeof listSchema>) {
    return this.newsletter.list(q);
  }

  @Get('admin/newsletter/export.csv')
  @RequirePermissions('cms.manage')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  async export(@Query({ schema: filterSchema }) q: z.infer<typeof filterSchema>, @Res({ passthrough: true }) res: Response): Promise<string> {
    const { csv, count } = await this.newsletter.exportCsv(q);
    res.setHeader('Content-Disposition', `attachment; filename="rshub-newsletter-${istDate()}.csv"`);
    res.setHeader('X-Total-Count', String(count));
    return csv;
  }
}
