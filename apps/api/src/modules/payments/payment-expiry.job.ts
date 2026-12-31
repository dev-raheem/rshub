import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { AppConfig } from '../../config/app-config.js';
import { PaymentsService } from './payments.service.js';

export interface ExpiryRunResult {
  checked: number;
  expired: number;
  confirmed: number;
  skipped: number;
}

const JOB_NAME = 'payments.expire-unpaid-orders';
const BATCH = 50;
/** Stay well inside withAdvisoryLock's 120 s transaction timeout; the next run picks up the rest. */
const TIME_BUDGET_MS = 90_000;

/**
 * Every minute: unpaid online orders past `expiresAt` are either confirmed (Razorpay says a payment
 * was captured/authorized after all) or cancelled with stock released, the coupon returned and the
 * payment marked FAILED. Runs on one instance at a time (Postgres advisory lock).
 * Also runs once shortly after boot, so scale-to-zero hosts catch up as soon as an instance wakes.
 */
@Injectable()
export class PaymentExpiryJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(PaymentExpiryJob.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService,
    private readonly config: AppConfig,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.isTest) return;
    setTimeout(() => void this.cron(), 5_000).unref();
  }

  @Cron(CronExpression.EVERY_MINUTE, { name: JOB_NAME })
  async cron(): Promise<void> {
    try {
      const res = await this.runExpiry();
      if (res && res.checked > 0) this.logger.log(`Expiry: ${JSON.stringify(res)}`);
    } catch (err) {
      this.logger.error(`Expiry job failed: ${(err as Error).message}`, (err as Error).stack);
    }
  }

  /** The job body (public for tests). Returns null when another instance holds the lock. */
  async runExpiry(now: Date = new Date()): Promise<ExpiryRunResult | null> {
    return this.prisma.withAdvisoryLock(JOB_NAME, async () => {
      const started = Date.now();
      const due = await this.prisma.order.findMany({
        where: { paymentMethod: 'RAZORPAY', status: { in: ['PENDING_PAYMENT', 'PAYMENT_FAILED'] }, expiresAt: { lte: now } },
        orderBy: { expiresAt: 'asc' },
        take: BATCH,
        select: { id: true, orderNumber: true },
      });
      const result: ExpiryRunResult = { checked: 0, expired: 0, confirmed: 0, skipped: 0 };
      for (const order of due) {
        if (Date.now() - started > TIME_BUDGET_MS) break;
        result.checked++;
        try {
          const outcome = await this.payments.expireOrder(order.id, now);
          if (outcome === 'EXPIRED') result.expired++;
          else if (outcome === 'CONFIRMED') result.confirmed++;
          else result.skipped++;
        } catch (err) {
          result.skipped++;
          this.logger.error(`Expiry of ${order.orderNumber} failed: ${(err as Error).message}`);
        }
      }
      return result;
    });
  }
}
