import type { Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { seedRbac } from '../../prisma/seed/rbac.js';
import { seedCategories } from '../../prisma/seed/categories.js';
import { createAppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { MailService } from '../../src/common/messaging/mail.service.js';
import { PushService } from '../../src/common/messaging/push.service.js';
import { SmsService } from '../../src/common/messaging/sms.service.js';
import { PrismaService } from '../../src/common/prisma/prisma.service.js';
import { RedisService } from '../../src/common/redis/redis.service.js';
import { AppConfig } from '../../src/config/app-config.js';

export interface TestApp {
  app: NestExpressApplication;
  prisma: PrismaService;
  redis: RedisService;
  mail: MailService;
  sms: SmsService;
  push: PushService;
  http: () => ReturnType<typeof request>;
  /** wipe all data (keeps schema), re-seed RBAC + categories, flush the test Redis DB */
  reset: () => Promise<void>;
  close: () => Promise<void>;
}

/**
 * Boots the API exactly like production (same middleware, guards, filters).
 * @param opts.features feature modules to load (default: all). Pass only yours, e.g. `[CatalogModule]`,
 *   so unrelated, in-progress modules can never break your tests.
 */
export async function createTestApp(opts: { features?: Type[] } = {}): Promise<TestApp> {
  const moduleRef = await Test.createTestingModule({ imports: [createAppModule(opts.features)] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ rawBody: true, logger: ['error'] });
  configureApp(app, app.get(AppConfig));
  await app.init();
  const prisma = app.get(PrismaService);
  const redis = app.get(RedisService);
  const t: TestApp = {
    app,
    prisma,
    redis,
    mail: app.get(MailService),
    sms: app.get(SmsService),
    push: app.get(PushService),
    http: () => request(app.getHttpServer()),
    reset: async () => {
      await resetDatabase(prisma);
      await flushTestRedis(redis);
      await seedRbac(prisma as never);
      await seedCategories(prisma as never);
      t.mail.outbox.length = 0;
      t.sms.outbox.length = 0;
      t.push.outbox.length = 0;
    },
    close: async () => {
      await app.close();
    },
  };
  return t;
}

export async function resetDatabase(prisma: PrismaService): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

async function flushTestRedis(redis: RedisService): Promise<void> {
  const url = process.env.REDIS_URL ?? '';
  if (process.env.NODE_ENV !== 'test' || !/\/(1[0-5]|[1-9])$/.test(url)) {
    throw new Error(`Refusing to flush Redis outside an isolated test DB (REDIS_URL=${url})`);
  }
  await redis.client.flushdb();
}
