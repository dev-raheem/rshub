import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { formatINR, zId, zPaise, type Paginated } from '@rshub/shared';
import { z } from 'zod';
import { AuditService } from '../../common/audit/audit.service.js';
import { AppException } from '../../common/errors/app-exception.js';
import { DomainEvents } from '../../common/events/domain-events.js';
import { pageQuerySchema, paginated, skipTake } from '../../common/http/pagination.js';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service.js';
import type { Prisma, Refund } from '../../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { OrderStateService, type StatusChange } from '../order-state/order-state.service.js';
import { lockOrder, lockPayment, ORDER_TX } from '../orders/order-tx.js';
import { OrderErrorCode } from './payment-errors.js';
import { RAZORPAY_GATEWAY, RazorpayApiError, RazorpayGateway, type RazorpayRefund } from './razorpay.gateway.js';
import {
  activeRefundTotal,
  cancellationRefundTarget,
  codCollectedPaise,
  derivePaymentStatus,
  refundableBalance,
} from './refund-math.js';

export const adminRefundQuerySchema = pageQuerySchema.extend({
  status: z.enum(['PENDING', 'PROCESSED', 'FAILED']).optional(),
  method: z.enum(['RAZORPAY', 'MANUAL']).optional(),
  orderId: zId.optional(),
  orderNumber: z.string().trim().toUpperCase().max(40).optional(),
});
export type AdminRefundQuery = z.infer<typeof adminRefundQuerySchema>;

export const adminRefundSchema = z.object({
  amountPaise: zPaise.refine((v) => v >= 100, 'The minimum refund is ₹1'),
  reason: z.string().trim().min(3).max(300),
  orderItemId: zId.optional(),
});
export type AdminRefundInput = z.infer<typeof adminRefundSchema>;

export const markRefundProcessedSchema = z.object({
  /** UTR / UPI reference of the bank transfer */
  reference: z.string().trim().min(3).max(100),
});

/** Admin/finance view of a refund (GET /admin/refunds and refund mutations). */
export interface AdminRefundView {
  id: string;
  orderId: string;
  orderNumber: string;
  customer: { id: string; name: string };
  paymentId: string | null;
  orderItemId: string | null;
  returnRequestId: string | null;
  amountPaise: number;
  status: 'PENDING' | 'PROCESSED' | 'FAILED';
  /** RAZORPAY = back to the original payment method; MANUAL = bank/UPI transfer recorded by finance (COD) */
  method: 'RAZORPAY' | 'MANUAL';
  providerRefundId: string | null;
  reason: string | null;
  failureReason: string | null;
  reference: string | null;
  initiatedById: string | null;
  createdAt: string;
  updatedAt: string;
  processedAt: string | null;
}

const refundViewInclude = {
  order: { select: { orderNumber: true, user: { select: { id: true, name: true } } } },
} satisfies Prisma.RefundInclude;

type RefundViewRow = Prisma.RefundGetPayload<{ include: typeof refundViewInclude }>;

function toAdminRefundView(r: RefundViewRow): AdminRefundView {
  return {
    id: r.id,
    orderId: r.orderId,
    orderNumber: r.order.orderNumber,
    customer: { id: r.order.user.id, name: r.order.user.name },
    paymentId: r.paymentId,
    orderItemId: r.orderItemId,
    returnRequestId: r.returnRequestId,
    amountPaise: r.amountPaise,
    status: r.status,
    method: r.method === 'MANUAL' ? 'MANUAL' : 'RAZORPAY',
    providerRefundId: r.providerRefundId,
    reason: r.reason,
    failureReason: r.failureReason,
    reference: r.reference,
    initiatedById: r.initiatedById,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    processedAt: r.processedAt?.toISOString() ?? null,
  };
}

function notesOf(entity: { notes?: unknown }): Record<string, string> {
  return entity.notes && typeof entity.notes === 'object' && !Array.isArray(entity.notes) ? (entity.notes as Record<string, string>) : {};
}

/** A refund issued automatically because items were cancelled (not a return, not an admin refund). */
function isCancellationRefund(r: { returnRequestId: string | null; initiatedById: string | null }): boolean {
  return r.returnRequestId === null && r.initiatedById === null;
}

export interface WebhookOutcome {
  status: 'PROCESSED' | 'IGNORED' | 'FAILED';
  note?: string;
}

/**
 * Refunds: automatic (cancellations, returns, late/duplicate captures) and manual (admin).
 *
 * Never refunds more than was captured: every refund is created inside a transaction holding the
 * Order and Payment row locks, after summing existing non-failed refunds. Razorpay is called only
 * after commit; the providerRefundId is unique and webhook/retry paths adopt an existing Razorpay
 * refund (matched by notes.refundId) instead of creating a second one.
 */
@Injectable()
export class RefundsService implements OnModuleInit {
  private readonly logger = new Logger(RefundsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(RAZORPAY_GATEWAY) private readonly razorpay: RazorpayGateway,
    private readonly events: DomainEvents,
    private readonly orderState: OrderStateService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    this.events.on('order.items_cancelled', async (e) => {
      await this.reconcileCancellations(e.orderId, e.reason);
    });
    this.events.on('return.received', async (e) => {
      await this.refundReturn(e.returnRequestId);
    });
  }

  // ── automatic refunds ──────────────────────────────────────────────────────

  /**
   * Make sure a prepaid order has refunds covering all its cancelled items (plus shipping/COD fee once
   * the whole order is cancelled). Idempotent: repeated calls/events create nothing new.
   */
  async reconcileCancellations(orderId: string, reason: string): Promise<Refund | null> {
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, select: { paymentMethod: true } });
    if (!order || order.paymentMethod !== 'RAZORPAY') return null; // COD: unpaid cancellations owe nothing

    const refund = await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, orderId);
      const payment = await this.primaryCapturedPayment(tx, orderId);
      if (!payment) return null;
      await lockPayment(tx, payment.id);
      const fresh = await tx.order.findUniqueOrThrow({
        where: { id: orderId },
        select: { shippingPaise: true, codFeePaise: true, items: { select: { status: true, netPaise: true } } },
      });
      const refunds = await tx.refund.findMany({
        where: { paymentId: payment.id },
        select: { amountPaise: true, status: true, returnRequestId: true, initiatedById: true },
      });
      const target = cancellationRefundTarget(fresh.items, fresh);
      // FAILED cancellation refunds still count as "covered": finance retries them instead of duplicating.
      const covered = refunds.filter(isCancellationRefund).reduce((s, r) => s + r.amountPaise, 0);
      const amount = Math.min(target - covered, refundableBalance(payment.amountPaise, refunds));
      if (amount <= 0) return null;
      const created = await tx.refund.create({
        data: { orderId, paymentId: payment.id, amountPaise: amount, status: 'PENDING', method: 'RAZORPAY', reason: `Cancelled: ${reason}`.slice(0, 300) },
      });
      await this.syncPaymentStatus(tx, orderId);
      return created;
    }, ORDER_TX);

    if (refund) {
      await this.notifyInitiated(refund);
      await this.submitToRazorpay(refund.id);
    }
    return refund;
  }

  /** Refund a received return (Razorpay back-to-source, or a MANUAL refund for COD). Idempotent. */
  async refundReturn(returnRequestId: string): Promise<Refund | null> {
    const head = await this.prisma.returnRequest.findUnique({ where: { id: returnRequestId }, select: { orderId: true } });
    if (!head) return null;

    const result = await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, head.orderId);
      const rr = await tx.returnRequest.findUniqueOrThrow({
        where: { id: returnRequestId },
        include: {
          orderItem: { select: { id: true, status: true } },
          order: { select: { paymentMethod: true, shippingPaise: true, codFeePaise: true } },
        },
      });
      if (rr.status !== 'RECEIVED' || rr.orderItem.status !== 'RETURNED') return null;
      if ((await tx.refund.count({ where: { returnRequestId } })) > 0) return null;

      let refund: Refund;
      if (rr.order.paymentMethod === 'RAZORPAY') {
        const payment = await this.primaryCapturedPayment(tx, rr.orderId);
        if (!payment) {
          this.logger.error(`Return ${rr.id}: order ${rr.orderId} has no captured Razorpay payment to refund`);
          return null;
        }
        await lockPayment(tx, payment.id);
        const refunds = await tx.refund.findMany({ where: { paymentId: payment.id }, select: { amountPaise: true, status: true } });
        const amount = Math.min(rr.refundAmountPaise, refundableBalance(payment.amountPaise, refunds));
        if (amount <= 0) {
          this.logger.warn(`Return ${rr.id}: nothing left to refund on payment ${payment.id}`);
          return null;
        }
        refund = await tx.refund.create({
          data: {
            orderId: rr.orderId, paymentId: payment.id, orderItemId: rr.orderItemId, returnRequestId: rr.id,
            amountPaise: amount, status: 'PENDING', method: 'RAZORPAY', reason: `Return: ${rr.reason}`,
          },
        });
      } else {
        const items = await tx.orderItem.findMany({ where: { orderId: rr.orderId }, select: { status: true, netPaise: true } });
        const refunds = await tx.refund.findMany({ where: { orderId: rr.orderId }, select: { amountPaise: true, status: true } });
        const capacity = Math.max(0, codCollectedPaise(items, rr.order) - activeRefundTotal(refunds));
        const amount = Math.min(rr.refundAmountPaise, capacity);
        if (amount <= 0) {
          this.logger.warn(`Return ${rr.id}: nothing left to refund on COD order ${rr.orderId}`);
          return null;
        }
        const payment = await tx.payment.findFirst({ where: { orderId: rr.orderId }, orderBy: { createdAt: 'asc' }, select: { id: true } });
        refund = await tx.refund.create({
          data: {
            orderId: rr.orderId, paymentId: payment?.id ?? null, orderItemId: rr.orderItemId, returnRequestId: rr.id,
            amountPaise: amount, status: 'PENDING', method: 'MANUAL', reason: `Return: ${rr.reason}`,
          },
        });
      }
      const change = await this.orderState.transitionItems(tx, { itemIds: [rr.orderItemId], to: 'REFUND_INITIATED', actor: 'SYSTEM' });
      await tx.returnRequest.update({ where: { id: rr.id }, data: { status: 'REFUND_INITIATED' } });
      await this.syncPaymentStatus(tx, rr.orderId);
      return { refund, change };
    }, ORDER_TX);

    if (!result) return null;
    await this.orderState.publish(result.change);
    if (result.refund.method === 'RAZORPAY') await this.submitToRazorpay(result.refund.id);
    return result.refund;
  }

  /** Refund a second captured payment on an order that was already paid (customer charged twice). */
  async refundDuplicatePayment(paymentRowId: string): Promise<Refund | null> {
    const head = await this.prisma.payment.findUnique({ where: { id: paymentRowId }, select: { orderId: true } });
    if (!head) return null;
    const refund = await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, head.orderId);
      await lockPayment(tx, paymentRowId);
      const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentRowId } });
      if (!payment.capturedAt) return null;
      const refunds = await tx.refund.findMany({ where: { paymentId: paymentRowId }, select: { amountPaise: true, status: true } });
      const amount = refundableBalance(payment.amountPaise, refunds);
      if (amount <= 0) return null;
      const created = await tx.refund.create({
        data: { orderId: head.orderId, paymentId: paymentRowId, amountPaise: amount, method: 'RAZORPAY', reason: 'Duplicate payment refunded automatically' },
      });
      await this.syncPaymentStatus(tx, head.orderId);
      return created;
    }, ORDER_TX);
    if (refund) {
      await this.notifyInitiated(refund);
      await this.submitToRazorpay(refund.id);
    }
    return refund;
  }

  // ── admin / finance ────────────────────────────────────────────────────────

  async list(q: AdminRefundQuery): Promise<Paginated<AdminRefundView>> {
    const where: Prisma.RefundWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.method ? { method: q.method } : {}),
      ...(q.orderId ? { orderId: q.orderId } : {}),
      ...(q.orderNumber ? { order: { orderNumber: q.orderNumber } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.refund.findMany({ where, include: refundViewInclude, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...skipTake(q) }),
      this.prisma.refund.count({ where }),
    ]);
    return paginated(rows.map(toAdminRefundView), total, q);
  }

  async view(refundId: string): Promise<AdminRefundView> {
    const row = await this.prisma.refund.findUnique({ where: { id: refundId }, include: refundViewInclude });
    if (!row) throw AppException.notFound('Refund');
    return toAdminRefundView(row);
  }

  /** Goodwill / adjustment refund, capped by what is still refundable (and by the item's net amount). */
  async createAdminRefund(orderId: string, input: AdminRefundInput, adminId: string): Promise<AdminRefundView> {
    const exists = await this.prisma.order.findUnique({ where: { id: orderId }, select: { id: true } });
    if (!exists) throw AppException.notFound('Order');

    const refund = await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, orderId);
      const order = await tx.order.findUniqueOrThrow({
        where: { id: orderId },
        select: { paymentMethod: true, shippingPaise: true, codFeePaise: true, items: { select: { id: true, status: true, netPaise: true } } },
      });
      let itemCap = Number.POSITIVE_INFINITY;
      if (input.orderItemId) {
        const item = order.items.find((i) => i.id === input.orderItemId);
        if (!item) throw AppException.notFound('Order item');
        // A cancelled item is settled by the automatic cancellation refund (order-level, not linked to the
        // item; a FAILED one is retried, not duplicated) — or was never paid for (COD). Never pay it out again.
        if (item.status === 'CANCELLED') {
          itemCap = 0;
        } else {
          const itemRefunds = await tx.refund.findMany({ where: { orderItemId: item.id }, select: { amountPaise: true, status: true } });
          itemCap = Math.max(0, item.netPaise - activeRefundTotal(itemRefunds));
        }
      }

      let balance: number;
      let paymentId: string | null;
      let method: 'RAZORPAY' | 'MANUAL';
      if (order.paymentMethod === 'RAZORPAY') {
        const payment = await this.primaryCapturedPayment(tx, orderId);
        if (!payment) throw AppException.conflict('This order has no captured online payment to refund.', OrderErrorCode.REFUND_NOT_ALLOWED);
        await lockPayment(tx, payment.id);
        const refunds = await tx.refund.findMany({ where: { paymentId: payment.id }, select: { amountPaise: true, status: true } });
        balance = refundableBalance(payment.amountPaise, refunds);
        paymentId = payment.id;
        method = 'RAZORPAY';
      } else {
        const refunds = await tx.refund.findMany({ where: { orderId }, select: { amountPaise: true, status: true } });
        const collected = codCollectedPaise(order.items, order);
        if (collected === 0) throw AppException.conflict('Nothing has been collected on this Cash on Delivery order yet.', OrderErrorCode.REFUND_NOT_ALLOWED);
        balance = Math.max(0, collected - activeRefundTotal(refunds));
        paymentId = (await tx.payment.findFirst({ where: { orderId }, orderBy: { createdAt: 'asc' }, select: { id: true } }))?.id ?? null;
        method = 'MANUAL';
      }
      const max = Math.max(0, Math.min(balance, itemCap));
      if (input.amountPaise > max) {
        throw AppException.unprocessable(`You can refund at most ${formatINR(max)} on this ${input.orderItemId ? 'item' : 'order'}.`, OrderErrorCode.REFUND_LIMIT_EXCEEDED, {
          maxRefundablePaise: max,
        });
      }
      const created = await tx.refund.create({
        data: {
          orderId, paymentId, orderItemId: input.orderItemId ?? null, amountPaise: input.amountPaise,
          status: 'PENDING', method, reason: input.reason, initiatedById: adminId,
        },
      });
      await this.syncPaymentStatus(tx, orderId);
      await this.audit.record(
        { action: 'refund.create', entityType: 'Refund', entityId: created.id, after: { orderId, amountPaise: input.amountPaise, reason: input.reason, orderItemId: input.orderItemId ?? null, method }, actorId: adminId },
        tx,
      );
      return created;
    }, ORDER_TX);

    await this.notifyInitiated(refund);
    if (refund.method === 'RAZORPAY') await this.submitToRazorpay(refund.id);
    return this.view(refund.id);
  }

  /** Finance confirms a MANUAL (COD) refund was paid by bank/UPI transfer. */
  async markProcessed(refundId: string, reference: string, adminId: string): Promise<AdminRefundView> {
    const head = await this.prisma.refund.findUnique({ where: { id: refundId }, select: { orderId: true } });
    if (!head) throw AppException.notFound('Refund');
    const change = await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, head.orderId);
      const refund = await tx.refund.findUniqueOrThrow({ where: { id: refundId } });
      if (refund.method !== 'MANUAL') {
        throw AppException.conflict('Only manual (bank/UPI transfer) refunds can be marked as processed.', OrderErrorCode.REFUND_NOT_ALLOWED);
      }
      if (refund.status === 'PROCESSED') throw AppException.conflict('This refund is already marked as processed.', OrderErrorCode.REFUND_NOT_ALLOWED);
      await tx.refund.update({ where: { id: refundId }, data: { status: 'PROCESSED', reference, processedAt: new Date(), failureReason: null } });
      const c = await this.finalizeProcessed(tx, refund);
      await this.syncPaymentStatus(tx, refund.orderId);
      await this.audit.record(
        { action: 'refund.mark_processed', entityType: 'Refund', entityId: refundId, before: { status: refund.status }, after: { status: 'PROCESSED', reference }, actorId: adminId },
        tx,
      );
      return c;
    }, ORDER_TX);
    if (change) await this.orderState.publish(change);
    else await this.notifyProcessed(refundId);
    return this.view(refundId);
  }

  /** Retry a FAILED Razorpay refund (re-checks the refundable balance; adopts an existing Razorpay refund). */
  async retry(refundId: string, adminId: string): Promise<AdminRefundView> {
    const head = await this.prisma.refund.findUnique({ where: { id: refundId }, select: { orderId: true } });
    if (!head) throw AppException.notFound('Refund');
    await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, head.orderId);
      const refund = await tx.refund.findUniqueOrThrow({ where: { id: refundId } });
      if (refund.method !== 'RAZORPAY' || refund.status !== 'FAILED') {
        throw AppException.conflict('Only failed Razorpay refunds can be retried.', OrderErrorCode.REFUND_NOT_ALLOWED);
      }
      if (!refund.paymentId) throw AppException.conflict('This refund is not linked to a payment.', OrderErrorCode.REFUND_NOT_ALLOWED);
      await lockPayment(tx, refund.paymentId);
      const payment = await tx.payment.findUniqueOrThrow({ where: { id: refund.paymentId } });
      const others = await tx.refund.findMany({ where: { paymentId: payment.id, id: { not: refundId } }, select: { amountPaise: true, status: true } });
      const balance = payment.capturedAt ? refundableBalance(payment.amountPaise, others) : 0;
      if (refund.amountPaise > balance) {
        throw AppException.unprocessable(`Only ${formatINR(balance)} can still be refunded on this payment.`, OrderErrorCode.REFUND_LIMIT_EXCEEDED, {
          maxRefundablePaise: balance,
        });
      }
      await tx.refund.update({ where: { id: refundId }, data: { status: 'PENDING', failureReason: null, providerRefundId: null } });
      await this.syncPaymentStatus(tx, refund.orderId);
      await this.audit.record(
        {
          action: 'refund.retry', entityType: 'Refund', entityId: refundId,
          before: { status: refund.status, failureReason: refund.failureReason, providerRefundId: refund.providerRefundId },
          after: { status: 'PENDING' }, actorId: adminId,
        },
        tx,
      );
    }, ORDER_TX);
    await this.submitToRazorpay(refundId, { adoptExisting: true });
    return this.view(refundId);
  }

  // ── Razorpay ───────────────────────────────────────────────────────────────

  /** refund.processed / refund.failed webhook. */
  async handleProviderRefund(entity: RazorpayRefund | undefined, eventType: 'refund.processed' | 'refund.failed'): Promise<WebhookOutcome> {
    if (!entity?.id) return { status: 'IGNORED', note: 'Missing refund entity' };
    const status = eventType === 'refund.processed' ? 'processed' : 'failed';
    let refund = await this.prisma.refund.findUnique({ where: { providerRefundId: entity.id }, select: { id: true } });
    if (!refund && status === 'processed') {
      // the Razorpay response to createRefund was lost (timeout): adopt by our own refund id in notes
      const localId = notesOf(entity).refundId;
      if (localId) {
        const candidate = await this.prisma.refund.findUnique({
          where: { id: localId },
          select: { id: true, providerRefundId: true, payment: { select: { providerPaymentId: true } } },
        });
        if (candidate && !candidate.providerRefundId && candidate.payment?.providerPaymentId === entity.payment_id) refund = { id: candidate.id };
      }
    }
    if (!refund) return { status: 'IGNORED', note: 'Unknown refund' };
    await this.applyProviderRefund(refund.id, { ...entity, status });
    return { status: 'PROCESSED' };
  }

  private async submitToRazorpay(refundId: string, opts: { adoptExisting?: boolean } = {}): Promise<void> {
    const refund = await this.prisma.refund.findUnique({
      where: { id: refundId },
      include: { payment: { select: { providerPaymentId: true } }, order: { select: { orderNumber: true } } },
    });
    if (!refund || refund.method !== 'RAZORPAY' || refund.status !== 'PENDING' || refund.providerRefundId) return;
    const providerPaymentId = refund.payment?.providerPaymentId;
    if (!providerPaymentId) {
      await this.markFailed(refundId, 'No captured Razorpay payment to refund');
      return;
    }
    try {
      let rp: RazorpayRefund | undefined;
      if (opts.adoptExisting) {
        const existing = await this.razorpay.fetchPaymentRefunds(providerPaymentId);
        rp = existing.find((r) => notesOf(r).refundId === refund.id && r.status !== 'failed');
      }
      rp ??= await this.razorpay.createRefund(providerPaymentId, {
        amountPaise: refund.amountPaise,
        notes: { refundId: refund.id, orderId: refund.orderId, orderNumber: refund.order.orderNumber },
        receipt: refund.id,
      });
      await this.applyProviderRefund(refundId, rp);
    } catch (err) {
      const reason = err instanceof RazorpayApiError ? (err.providerDescription ?? err.message) : 'Refund request failed';
      this.logger.error(`Razorpay refund ${refundId} failed: ${reason}`);
      await this.markFailed(refundId, reason);
    }
  }

  private async applyProviderRefund(refundId: string, rp: Pick<RazorpayRefund, 'id' | 'status'>): Promise<void> {
    const head = await this.prisma.refund.findUnique({ where: { id: refundId }, select: { orderId: true } });
    if (!head) return;
    const result = await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, head.orderId);
      const refund = await tx.refund.findUniqueOrThrow({ where: { id: refundId } });
      if (refund.providerRefundId && refund.providerRefundId !== rp.id) {
        this.logger.warn(`Refund ${refundId} is linked to ${refund.providerRefundId}, ignoring update for ${rp.id}`);
        return null;
      }
      const data: Prisma.RefundUpdateInput = {};
      if (!refund.providerRefundId) data.providerRefundId = rp.id;
      let processedNow = false;
      if (refund.status !== 'PROCESSED') {
        if (rp.status === 'processed') {
          Object.assign(data, { status: 'PROCESSED', processedAt: new Date(), failureReason: null });
          processedNow = true;
        } else if (rp.status === 'failed') {
          Object.assign(data, { status: 'FAILED', failureReason: 'The refund failed at Razorpay' });
        } else if (refund.status === 'FAILED') {
          Object.assign(data, { status: 'PENDING', failureReason: null });
        }
      }
      if (Object.keys(data).length > 0) await tx.refund.update({ where: { id: refundId }, data });
      const change = processedNow ? await this.finalizeProcessed(tx, refund) : null;
      await this.syncPaymentStatus(tx, refund.orderId);
      return { processedNow, change, failedNow: rp.status === 'failed' && refund.status !== 'FAILED' && refund.status !== 'PROCESSED' };
    }, ORDER_TX);
    if (!result) return;
    if (result.change) await this.orderState.publish(result.change);
    else if (result.processedNow) await this.notifyProcessed(refundId);
    if (result.failedNow) await this.notifyAdminsFailed(refundId, 'The refund failed at Razorpay');
  }

  private async markFailed(refundId: string, reason: string): Promise<void> {
    const head = await this.prisma.refund.findUnique({ where: { id: refundId }, select: { orderId: true } });
    if (!head) return;
    const changed = await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, head.orderId);
      const res = await tx.refund.updateMany({
        where: { id: refundId, status: 'PENDING' },
        data: { status: 'FAILED', failureReason: reason.slice(0, 300) },
      });
      if (res.count > 0) await this.syncPaymentStatus(tx, head.orderId);
      return res.count > 0;
    }, ORDER_TX);
    if (changed) await this.notifyAdminsFailed(refundId, reason);
  }

  /** Refund money reached the customer: complete the linked return (item → REFUNDED). */
  private async finalizeProcessed(tx: Tx, refund: Refund): Promise<StatusChange | null> {
    if (!refund.returnRequestId) return null;
    const rr = await tx.returnRequest.findUnique({ where: { id: refund.returnRequestId }, select: { id: true, status: true, orderItemId: true } });
    if (!rr || rr.status !== 'REFUND_INITIATED') return null;
    await tx.returnRequest.update({ where: { id: rr.id }, data: { status: 'REFUNDED' } });
    const item = await tx.orderItem.findUniqueOrThrow({ where: { id: rr.orderItemId }, select: { status: true } });
    if (item.status !== 'REFUND_INITIATED') return null;
    return this.orderState.transitionItems(tx, { itemIds: [rr.orderItemId], to: 'REFUNDED', actor: 'SYSTEM' });
  }

  /** Keep Payment.status and Order.paymentStatus in line with captured amounts and active refunds. */
  async syncPaymentStatus(tx: Tx, orderId: string): Promise<void> {
    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      select: {
        paymentMethod: true, paymentStatus: true, shippingPaise: true, codFeePaise: true,
        items: { select: { status: true, netPaise: true } },
        payments: { orderBy: { createdAt: 'asc' }, select: { id: true, providerOrderId: true, capturedAt: true, amountPaise: true, status: true } },
        refunds: { select: { paymentId: true, amountPaise: true, status: true } },
      },
    });
    if (order.paymentMethod === 'RAZORPAY') {
      for (const p of order.payments.filter((x) => x.capturedAt)) {
        const status = derivePaymentStatus(p.amountPaise, order.refunds.filter((r) => r.paymentId === p.id));
        if (p.status !== status) await tx.payment.update({ where: { id: p.id }, data: { status } });
        if (p.providerOrderId && order.paymentStatus !== status) await tx.order.update({ where: { id: orderId }, data: { paymentStatus: status } });
      }
      return;
    }
    const refunded = activeRefundTotal(order.refunds);
    const primary = order.payments[0];
    let status: 'CAPTURED' | 'PARTIALLY_REFUNDED' | 'REFUNDED' | null = null;
    if (refunded > 0) status = refunded >= codCollectedPaise(order.items, order) ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
    else if (order.paymentStatus === 'PARTIALLY_REFUNDED' || order.paymentStatus === 'REFUNDED') status = 'CAPTURED';
    if (!status) return;
    if (order.paymentStatus !== status) await tx.order.update({ where: { id: orderId }, data: { paymentStatus: status } });
    if (primary && primary.status !== status) await tx.payment.update({ where: { id: primary.id }, data: { status } });
  }

  private primaryCapturedPayment(tx: Tx, orderId: string) {
    return tx.payment.findFirst({
      where: { orderId, provider: 'RAZORPAY', providerOrderId: { not: null }, capturedAt: { not: null } },
      orderBy: { createdAt: 'asc' },
    });
  }

  // ── notifications ──────────────────────────────────────────────────────────

  private async notifyInitiated(refund: Refund): Promise<void> {
    const order = await this.prisma.order.findUnique({ where: { id: refund.orderId }, select: { userId: true, orderNumber: true } });
    if (!order) return;
    const where = refund.method === 'MANUAL' ? 'Our team will transfer it to your bank account or UPI.' : 'It will be credited to your original payment method in 5–7 working days.';
    await this.notifications.notify(order.userId, {
      type: 'REFUND',
      title: 'Refund initiated',
      body: `A refund of ${formatINR(refund.amountPaise)} for order ${order.orderNumber} has been initiated. ${where}`,
      data: { orderId: refund.orderId, orderNumber: order.orderNumber, refundId: refund.id, url: `/account/orders/${refund.orderId}` },
    });
  }

  private async notifyProcessed(refundId: string): Promise<void> {
    const refund = await this.prisma.refund.findUnique({ where: { id: refundId }, include: { order: { select: { userId: true, orderNumber: true } } } });
    if (!refund) return;
    await this.notifications.notify(refund.order.userId, {
      type: 'REFUND',
      title: 'Refund processed',
      body: `Your refund of ${formatINR(refund.amountPaise)} for order ${refund.order.orderNumber} has been processed.`,
      data: { orderId: refund.orderId, orderNumber: refund.order.orderNumber, refundId, url: `/account/orders/${refund.orderId}` },
    });
  }

  private async notifyAdminsFailed(refundId: string, reason: string): Promise<void> {
    const refund = await this.prisma.refund.findUnique({ where: { id: refundId }, include: { order: { select: { orderNumber: true } } } });
    if (!refund) return;
    await this.notifications.notifyAdmins('refunds.manage', {
      type: 'REFUND',
      title: 'Refund failed',
      body: `Refund of ${formatINR(refund.amountPaise)} for order ${refund.order.orderNumber} failed: ${reason}. Retry it from Admin → Refunds.`,
      data: { refundId, orderId: refund.orderId, url: '/admin/refunds' },
    });
  }
}

