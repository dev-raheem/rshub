import { Injectable, Logger } from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception.js';
import { PrismaService, type Prisma } from '../../common/prisma/prisma.service.js';
import { AppConfig } from '../../config/app-config.js';
import { isUniqueViolation } from '../orders/order-tx.js';
import { OrderErrorCode } from './payment-errors.js';
import { PaymentsService } from './payments.service.js';
import type { RazorpayPayment, RazorpayRefund } from './razorpay.gateway.js';
import { sha256Hex, verifyWebhookSignature } from './razorpay-signature.js';
import { RefundsService, type WebhookOutcome } from './refunds.service.js';

/** Razorpay webhook envelope (only the parts we read). */
interface RazorpayWebhookPayload {
  event?: unknown;
  payload?: {
    payment?: { entity?: RazorpayPayment };
    refund?: { entity?: RazorpayRefund };
    order?: { entity?: unknown };
  };
}

export type WebhookResult = WebhookOutcome['status'] | 'DUPLICATE';

const PROVIDER = 'razorpay';
/** A delivery stuck in RECEIVED (process crashed mid-way) may be re-processed after this long. */
const STALE_CLAIM_MS = 5 * 60_000;

/**
 * POST /webhooks/razorpay. Verifies X-Razorpay-Signature over the raw body, records every delivery
 * once in WebhookEvent (unique per provider event id) and dispatches it to the idempotent payment /
 * refund handlers. Valid deliveries always get 200 — including unknown events (IGNORED) and business
 * failures (FAILED, recorded with the reason) — except unexpected/transient errors, which return 503
 * so Razorpay redelivers; a redelivery of a FAILED event is processed again.
 */
@Injectable()
export class RazorpayWebhookService {
  private readonly logger = new Logger(RazorpayWebhookService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly payments: PaymentsService,
    private readonly refunds: RefundsService,
  ) {}

  async handle(rawBody: Buffer | undefined, signature: string | undefined, eventIdHeader: string | undefined): Promise<{ status: WebhookResult }> {
    const secret = this.config.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) throw AppException.notConfigured('Razorpay webhooks');
    const body = rawBody ?? Buffer.alloc(0);
    if (!verifyWebhookSignature(body, signature, secret)) {
      throw AppException.badRequest('Invalid webhook signature.', OrderErrorCode.INVALID_SIGNATURE);
    }

    let payload: RazorpayWebhookPayload;
    try {
      payload = JSON.parse(body.toString('utf8')) as RazorpayWebhookPayload;
    } catch {
      throw AppException.badRequest('Malformed webhook payload.');
    }
    if (!payload || typeof payload !== 'object') throw AppException.badRequest('Malformed webhook payload.');
    const eventType = typeof payload.event === 'string' && payload.event ? payload.event.slice(0, 100) : 'unknown';
    const eventId = (eventIdHeader?.trim() || `sha256:${sha256Hex(body)}`).slice(0, 200);

    const claim = await this.claim(eventId, eventType, payload);
    if (!claim) return { status: 'DUPLICATE' };

    let outcome: WebhookOutcome;
    try {
      outcome = await this.dispatch(eventType, payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.prisma.webhookEvent.update({
        where: { id: claim.id },
        data: { status: 'FAILED', error: message.slice(0, 500), processedAt: new Date() },
      });
      if (err instanceof AppException && err.getStatus() < 500) {
        this.logger.warn(`Razorpay webhook ${eventType} (${eventId}) rejected: ${message}`);
        return { status: 'FAILED' };
      }
      this.logger.error(`Razorpay webhook ${eventType} (${eventId}) failed: ${message}`, (err as Error)?.stack);
      throw AppException.unavailable('The webhook could not be processed right now. Please retry.');
    }
    await this.prisma.webhookEvent.update({
      where: { id: claim.id },
      data: { status: outcome.status, error: outcome.note?.slice(0, 500) ?? null, processedAt: new Date() },
    });
    return { status: outcome.status };
  }

  private dispatch(eventType: string, payload: RazorpayWebhookPayload): Promise<WebhookOutcome> {
    const p = payload.payload ?? {};
    switch (eventType) {
      case 'payment.authorized':
      case 'payment.captured':
      case 'order.paid':
        return this.payments.handleWebhookPayment(p.payment?.entity);
      case 'payment.failed':
        return this.payments.handlePaymentFailed(p.payment?.entity);
      case 'refund.processed':
      case 'refund.failed':
        return this.refunds.handleProviderRefund(p.refund?.entity, eventType);
      default:
        return Promise.resolve({ status: 'IGNORED', note: `Unhandled event ${eventType}` });
    }
  }

  /** Record the delivery exactly once. Returns null for a duplicate that must not be processed again. */
  private async claim(eventId: string, eventType: string, payload: RazorpayWebhookPayload): Promise<{ id: string } | null> {
    try {
      return await this.prisma.webhookEvent.create({
        data: { provider: PROVIDER, eventId, eventType, payload: payload as Prisma.InputJsonObject, status: 'RECEIVED' },
        select: { id: true },
      });
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }
    const existing = await this.prisma.webhookEvent.findUnique({ where: { provider_eventId: { provider: PROVIDER, eventId } }, select: { id: true } });
    if (!existing) return null;
    const res = await this.prisma.webhookEvent.updateMany({
      where: {
        id: existing.id,
        OR: [{ status: 'FAILED' }, { status: 'RECEIVED', receivedAt: { lt: new Date(Date.now() - STALE_CLAIM_MS) } }],
      },
      data: { status: 'RECEIVED', receivedAt: new Date(), error: null, processedAt: null },
    });
    return res.count === 1 ? existing : null;
  }
}
