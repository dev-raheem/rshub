import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { AppConfig } from '../../config/app-config.js';
import { UTC_NOW, utcTs } from '../commissions/sql.js';

/**
 * Every 10 minutes (and once shortly after boot, for scale-to-zero hosts): a Commission becomes ELIGIBLE for payout once its eligibleAt (delivery + return window,
 * set by OrderStateService) has passed AND the order item is still DELIVERED (no open return,
 * not returned/refunded). Runs on one instance at a time via a Postgres advisory lock.
 */
@Injectable()
export class PayoutEligibilityService implements OnApplicationBootstrap {
  private readonly logger = new Logger(PayoutEligibilityService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.isTest) return;
    setTimeout(() => void this.scheduled(), 15_000).unref();
  }

  @Cron(CronExpression.EVERY_10_MINUTES, { name: 'payout-eligibility' })
  async scheduled(): Promise<void> {
    try {
      const res = await this.runEligibility();
      if (res.moved > 0) this.logger.log(`Marked ${res.moved} commission line(s) eligible for payout`);
    } catch (err) {
      this.logger.error(`Payout eligibility job failed: ${(err as Error).message}`, (err as Error).stack);
    }
  }

  /** Job body (public so tests and ops tooling can trigger it). `skipped` = another instance holds the lock. */
  async runEligibility(now: Date = new Date()): Promise<{ moved: number; skipped: boolean }> {
    const moved = await this.prisma.withAdvisoryLock('payouts:eligibility', (tx) =>
      tx.$executeRaw`
        UPDATE "Commission" c
        SET "status" = 'ELIGIBLE', "updatedAt" = ${UTC_NOW}
        FROM "OrderItem" oi
        WHERE oi."id" = c."orderItemId"
          AND c."status" = 'PENDING'
          AND c."eligibleAt" IS NOT NULL
          AND c."eligibleAt" <= ${utcTs(now)}
          AND oi."status" = 'DELIVERED'`,
    );
    return moved === null ? { moved: 0, skipped: true } : { moved, skipped: false };
  }
}
