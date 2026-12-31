import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { AppConfig } from '../../config/app-config.js';
import { Prisma, PrismaClient } from '../../generated/prisma/client.js';

export type Tx = Prisma.TransactionClient;
export { Prisma };

/**
 * Single PrismaClient per process (PostgreSQL via the node-postgres driver adapter).
 * Use `prisma.$transaction(async (tx) => …)` for multi-statement invariants (stock, payments, payouts).
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor(config: AppConfig) {
    super({
      // Idle connections are recycled after 30 s: some hosts (e.g. Netlify Server) cut outbound
      // connections that stay quiet for 60 s, and a pool must never hand out a dead one.
      adapter: new PrismaPg({ connectionString: config.env.DATABASE_URL, max: config.isTest ? 5 : 15, idleTimeoutMillis: 30_000 }),
      log: config.isDev ? ['warn', 'error'] : ['error'],
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log('Connected to PostgreSQL');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /**
   * Run `fn` holding a transaction-scoped Postgres advisory lock so scheduled jobs execute on only one
   * instance at a time. Returns null (without running fn) if another instance holds the lock.
   */
  async withAdvisoryLock<T>(lockName: string, fn: (tx: Tx) => Promise<T>, timeoutMs = 120_000): Promise<T | null> {
    return this.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext(${lockName})) AS locked`;
        if (!rows[0]?.locked) return null;
        return fn(tx);
      },
      { timeout: timeoutMs, maxWait: 5_000 },
    );
  }
}
