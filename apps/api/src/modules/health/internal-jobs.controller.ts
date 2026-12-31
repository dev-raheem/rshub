import { timingSafeEqual } from 'node:crypto';
import { Controller, Headers, HttpCode, Logger, Post } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../common/auth/decorators.js';
import { AppException } from '../../common/errors/app-exception.js';
import { AppConfig } from '../../config/app-config.js';
import { PaymentExpiryJob } from '../payments/payment-expiry.job.js';
import { PayoutEligibilityService } from '../payouts/payout-eligibility.service.js';

/**
 * Runs the scheduled jobs on demand, for hosts where the API scales to zero and in-process cron timers
 * cannot be relied on (Netlify Server: a scheduled function calls this every 10 minutes).
 * Disabled unless JOBS_SECRET is set; callers must send it in `x-jobs-secret`.
 */
@ApiExcludeController()
@Controller('internal/jobs')
export class InternalJobsController {
  private readonly logger = new Logger(InternalJobsController.name);

  constructor(
    private readonly config: AppConfig,
    private readonly moduleRef: ModuleRef,
  ) {}

  @Public()
  @SkipThrottle()
  @Post()
  @HttpCode(200)
  async run(@Headers('x-jobs-secret') secret: string | undefined) {
    const expected = this.config.env.JOBS_SECRET;
    const ok = !!expected && !!secret && secret.length === expected.length && timingSafeEqual(Buffer.from(secret), Buffer.from(expected));
    if (!ok) throw AppException.notFound('Route');

    const expiry = this.moduleRef.get(PaymentExpiryJob, { strict: false });
    const payouts = this.moduleRef.get(PayoutEligibilityService, { strict: false });
    const [expired, eligibility] = await Promise.all([expiry.runExpiry(), payouts.runEligibility()]);
    this.logger.log(`jobs run: expiry=${JSON.stringify(expired)} eligibility=${JSON.stringify(eligibility)}`);
    return { expiry: expired, eligibility };
  }
}
