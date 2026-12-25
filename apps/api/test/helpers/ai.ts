import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { PERMISSIONS, type Permission } from '@rshub/shared';
import request from 'supertest';
import { seedCategories } from '../../prisma/seed/categories.js';
import { seedRbac } from '../../prisma/seed/rbac.js';
import { createAppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { MailService } from '../../src/common/messaging/mail.service.js';
import { PushService } from '../../src/common/messaging/push.service.js';
import { SmsService } from '../../src/common/messaging/sms.service.js';
import { PrismaService } from '../../src/common/prisma/prisma.service.js';
import { RedisService } from '../../src/common/redis/redis.service.js';
import { AppConfig } from '../../src/config/app-config.js';
import type { OrderStatus, Prisma } from '../../src/generated/prisma/client.js';
import {
  AI_PROVIDER,
  type AiChatRequest,
  type AiChatResult,
  type AiProvider,
  type AiStopReason,
  type AiToolResult,
} from '../../src/modules/ai/providers/ai-provider.js';
import { resetDatabase, type TestApp } from './app.js';
import { createUser, loginBearer } from './factories.js';

// ── scripted fake provider ───────────────────────────────────────────────────

export interface ScriptedTurn {
  text?: string;
  toolCalls?: { name: string; input: unknown; id?: string }[];
  stopReason?: AiStopReason;
}
/** A scripted model response, either fixed or computed from the request (e.g. from tool results). */
export type ScriptStep = ScriptedTurn | ((req: AiChatRequest) => ScriptedTurn);

let toolSeq = 0;

/**
 * Deterministic stand-in for the LLM. Each `chat()` call consumes the next scripted step and returns
 * Anthropic-shaped blocks (text + tool_use) so persistence and replay behave exactly as in
 * production. Every request is recorded for assertions. Tests never reach the real Anthropic API.
 */
export class ScriptedProvider implements AiProvider {
  readonly name = 'scripted';
  readonly requests: AiChatRequest[] = [];
  private steps: ScriptStep[] = [];

  script(...steps: ScriptStep[]): this {
    this.steps = [...steps];
    this.requests.length = 0;
    return this;
  }

  get remaining(): number {
    return this.steps.length;
  }

  async chat(req: AiChatRequest): Promise<AiChatResult> {
    this.requests.push(JSON.parse(JSON.stringify(req)) as AiChatRequest);
    const step = this.steps.shift();
    if (!step) throw new Error('ScriptedProvider: no scripted response left');
    const turn = typeof step === 'function' ? step(req) : step;
    const toolCalls = (turn.toolCalls ?? []).map((c) => ({ id: c.id ?? `toolu_test_${++toolSeq}`, name: c.name, input: c.input }));
    const blocks: unknown[] = [];
    if (turn.text) blocks.push({ type: 'text', text: turn.text });
    for (const c of toolCalls) blocks.push({ type: 'tool_use', id: c.id, name: c.name, input: c.input });
    return {
      text: turn.text ?? '',
      toolCalls,
      stopReason: turn.stopReason ?? (toolCalls.length ? 'tool_use' : 'end_turn'),
      usage: { inputTokens: 100, outputTokens: 20 },
      blocks,
      model: req.model,
    };
  }

  toolResultBlocks(results: AiToolResult[]): unknown[] {
    return results.map((r) => ({ type: 'tool_result', tool_use_id: r.toolCallId, content: r.content, ...(r.isError ? { is_error: true } : {}) }));
  }
}

/** Parsed tool results (in order) carried by the last user turn of a request. */
export function lastToolResults(req: AiChatRequest): { content: unknown; isError: boolean }[] {
  const last = req.messages[req.messages.length - 1];
  if (!last || !Array.isArray(last.content)) return [];
  return (last.content as { type: string; content: string; is_error?: boolean }[])
    .filter((b) => b.type === 'tool_result')
    .map((b) => {
      let content: unknown = b.content;
      try {
        content = JSON.parse(b.content);
      } catch {
        /* plain text */
      }
      return { content, isError: !!b.is_error };
    });
}

/** Like createTestApp, but with AI_PROVIDER overridden (a ScriptedProvider, or null = not configured). */
export async function createAiTestApp(features: Type[], provider: AiProvider | null): Promise<TestApp> {
  const moduleRef = await Test.createTestingModule({ imports: [createAppModule(features)] })
    .overrideProvider(AI_PROVIDER)
    .useFactory({ factory: () => provider })
    .compile();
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
      const url = process.env.REDIS_URL ?? '';
      if (process.env.NODE_ENV !== 'test' || !/\/(1[0-5]|[1-9])$/.test(url)) throw new Error(`Refusing to flush Redis (REDIS_URL=${url})`);
      await redis.client.flushdb();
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

// ── fixtures ─────────────────────────────────────────────────────────────────

let seq = 0;
const uniq = () => `${Date.now().toString(36)}${(seq++).toString(36)}`.toUpperCase();

/** A custom (non-system) role holding exactly `permissions`. */
export async function createRole(prisma: PrismaService, permissions: Permission[]): Promise<string> {
  const key = `TEST_ROLE_${uniq()}`;
  const perms = await prisma.permission.findMany({ where: { key: { in: permissions } } });
  if (perms.length !== permissions.length) throw new Error(`Unknown permission in ${permissions.join(',')} (known: ${Object.keys(PERMISSIONS).length})`);
  await prisma.role.create({
    data: { key, name: key, permissions: { create: perms.map((p) => ({ permissionId: p.id })) } },
  });
  return key;
}

/** A user holding exactly these permissions (via a custom role), with a Bearer client. */
export async function staffClient(app: NestExpressApplication, prisma: PrismaService, permissions: Permission[]) {
  const role = await createRole(prisma, permissions);
  const user = await createUser(prisma, { roles: [role] });
  return { user, client: await loginBearer(app, user.email!) };
}

export interface OrderLineInput {
  product: { id: string; sellerId: string; categoryId: string; title: string };
  variant: { id: string; sku: string; pricePaise: number; mrpPaise: number };
  quantity?: number;
  status?: OrderStatus;
  deliveredAt?: Date | null;
  isReturnable?: boolean;
}

/** A placed order with real OrderItems (what checkout writes), for AI/recommendation fixtures. */
export async function createOrderWithItems(
  prisma: PrismaService,
  userId: string,
  lines: OrderLineInput[],
  opts: { status?: OrderStatus; placedAt?: Date; paymentMethod?: 'COD' | 'RAZORPAY'; orderNumber?: string; couponDiscountPaise?: number; shippingPaise?: number } = {},
) {
  const id = uniq();
  const status = opts.status ?? 'CONFIRMED';
  const items = lines.map((l) => {
    const qty = l.quantity ?? 1;
    const line = l.variant.pricePaise * qty;
    return {
      productId: l.product.id,
      variantId: l.variant.id,
      sellerId: l.product.sellerId,
      title: l.product.title,
      sku: l.variant.sku,
      categoryId: l.product.categoryId,
      quantity: qty,
      unitPricePaise: l.variant.pricePaise,
      unitMrpPaise: l.variant.mrpPaise,
      lineTotalPaise: line,
      netPaise: line,
      taxablePaise: Math.round(line / 1.18),
      gstRateBps: 1800,
      hsnCode: '8517',
      status: l.status ?? status,
      isReturnable: l.isReturnable ?? true,
      returnWindowDays: 7,
      deliveredAt: l.deliveredAt ?? null,
      returnWindowEndsAt: l.deliveredAt ? new Date(l.deliveredAt.getTime() + 7 * 86_400_000) : null,
    } satisfies Omit<Prisma.OrderItemCreateManyOrderInput, 'orderId'>;
  });
  const itemsTotal = items.reduce((s, i) => s + i.lineTotalPaise, 0);
  const mrpTotal = lines.reduce((s, l) => s + l.variant.mrpPaise * (l.quantity ?? 1), 0);
  const coupon = opts.couponDiscountPaise ?? 0;
  const shipping = opts.shippingPaise ?? 0;
  return prisma.order.create({
    data: {
      orderNumber: opts.orderNumber ?? `RS${id}`,
      userId,
      status,
      paymentMethod: opts.paymentMethod ?? 'COD',
      paymentStatus: opts.paymentMethod === 'RAZORPAY' ? 'CAPTURED' : 'PENDING',
      idempotencyKey: `idem-${id}`,
      shippingAddress: { name: 'Asha Verma', phone: '+919876543210', line1: '12 MG Road', city: 'Pune', state: 'MH', pincode: '411001' },
      deliveryState: 'MH',
      itemsMrpPaise: mrpTotal,
      itemsTotalPaise: itemsTotal,
      productDiscountPaise: mrpTotal - itemsTotal,
      couponDiscountPaise: coupon,
      shippingPaise: shipping,
      totalPaise: itemsTotal - coupon + shipping,
      placedAt: opts.placedAt ?? new Date(),
      confirmedAt: status === 'PENDING_PAYMENT' ? null : (opts.placedAt ?? new Date()),
      items: { createMany: { data: items } },
    },
    include: { items: true },
  });
}
