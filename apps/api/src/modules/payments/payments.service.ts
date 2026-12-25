import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { BRAND, formatINR, type OrderDetail, type PlaceOrderResponse } from '@rshub/shared';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { AppException, ErrorCode } from '../../common/errors/app-exception.js';
import { DomainEvents } from '../../common/events/domain-events.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { SettingsService } from '../../common/settings/settings.service.js';
import { AppConfig } from '../../config/app-config.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { OrderStateService, type StatusChange } from '../order-state/order-state.service.js';
import { OrderViewService } from '../orders/order-view.service.js';
import {
  incrementSoldCount,
  isUniqueViolation,
  lockOrder,
  lockPayment,
  ORDER_TX,
  undoCouponRedemption,
  UNPAID_STATUSES,
} from '../orders/order-tx.js';
import { OrderErrorCode } from './payment-errors.js';
import { RAZORPAY_GATEWAY, RazorpayGateway, type RazorpayPayment } from './razorpay.gateway.js';
import { verifyCheckoutSignature } from './razorpay-signature.js';
import { codCollectedPaise, POST_DELIVERY_STATUSES } from './refund-math.js';
import { RefundsService, type WebhookOutcome } from './refunds.service.js';

export type CaptureOutcome = 'CONFIRMED' | 'ALREADY_CAPTURED' | 'REFUND_INITIATED' | 'DUPLICATE_REFUNDED';

/** POST /payments/razorpay/verify response. */
export interface PaymentVerifyResponse {
  /** CONFIRMED: order is paid and confirmed. REFUND_INITIATED: the payment arrived after the order was cancelled/expired, or was a duplicate, and is being refunded. */
  status: 'CONFIRMED' | 'REFUND_INITIATED';
  message: string;
  order: OrderDetail;
}

export type ExpiryOutcome = 'EXPIRED' | 'CONFIRMED' | 'SKIPPED';

const isUnpaidStatus = (s: string) => (UNPAID_STATUSES as readonly string[]).includes(s);

/**
 * Online (Razorpay) and COD payment lifecycle. Payment success is only ever accepted from Razorpay
 * itself (signed checkout response re-checked against the Razorpay API, or a signed webhook), and is
 * applied idempotently: Payment.providerPaymentId is UNIQUE and every capture runs under the Order
 * and Payment row locks.
 */
@Injectable()
export class PaymentsService implements OnModuleInit {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(RAZORPAY_GATEWAY) private readonly razorpay: RazorpayGateway,
    private readonly settings: SettingsService,
    private readonly orderState: OrderStateService,
    private readonly views: OrderViewService,
    private readonly notifications: NotificationsService,
    private readonly refunds: RefundsService,
    private readonly inventory: InventoryService,
    private readonly events: DomainEvents,
    private readonly config: AppConfig,
  ) {}

  onModuleInit(): void {
    // COD: cash is collected when the last package is delivered.
    this.events.on('shipment.delivered', async (e) => {
      await this.recordCodCollection(e.orderId);
    });
    // Any actor (customer, seller, admin, system) cancelling the last item of an unpaid order.
    this.events.on('order.items_cancelled', async (e) => {
      await this.settleUnpaidCancellation(e.orderId);
    });
  }

  /**
   * An order whose items are now all cancelled and on which nothing was ever captured: give the coupon
   * back and void the outstanding payment so finance never expects money for it. Idempotent (the
   * customer-cancel and expiry paths already do this in their own transaction).
   */
  async settleUnpaidCancellation(orderId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      if (!(await lockOrder(tx, orderId))) return;
      const remaining = await tx.orderItem.count({ where: { orderId, status: { not: 'CANCELLED' } } });
      if (remaining > 0) return;
      if ((await tx.payment.count({ where: { orderId, capturedAt: { not: null } } })) > 0) return;
      await undoCouponRedemption(tx, orderId);
      await tx.payment.updateMany({
        where: { orderId, capturedAt: null, status: { not: 'FAILED' } },
        data: { status: 'FAILED', failureReason: 'Order cancelled before payment' },
      });
      await tx.order.updateMany({ where: { id: orderId, paymentMethod: 'RAZORPAY', paymentStatus: { not: 'FAILED' } }, data: { paymentStatus: 'FAILED' } });
    }, ORDER_TX);
  }

  // ── availability ───────────────────────────────────────────────────────────

  /** Razorpay credentials present AND the admin setting `payment.razorpayEnabled` on. */
  async razorpayEnabled(): Promise<boolean> {
    if (!this.razorpay.isConfigured) return false;
    return Boolean(await this.settings.get('payment.razorpayEnabled'));
  }

  async assertRazorpayAvailable(): Promise<void> {
    if (!this.razorpay.isConfigured) throw AppException.notConfigured('Razorpay');
    if (!(await this.settings.get('payment.razorpayEnabled'))) {
      throw AppException.unprocessable(
        'Online payment is temporarily unavailable. Please choose Cash on Delivery or try again later.',
        OrderErrorCode.PAYMENT_METHOD_UNAVAILABLE,
      );
    }
  }

  // ── Razorpay order / checkout payload ──────────────────────────────────────

  /**
   * Create the Razorpay order for an unpaid online order exactly once and return its id. Concurrent
   * callers race on a conditional update; the loser adopts the winner's id (its own Razorpay order is
   * never shown to anyone and simply expires unpaid at Razorpay).
   */
  async ensureRazorpayOrder(orderId: string): Promise<{ providerOrderId: string; amountPaise: number }> {
    const order = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      select: {
        id: true,
        orderNumber: true,
        payments: { where: { provider: 'RAZORPAY' }, orderBy: { createdAt: 'asc' }, take: 1, select: { id: true, providerOrderId: true, amountPaise: true } },
      },
    });
    const payment = order.payments[0];
    if (!payment) throw AppException.conflict('This order has no online payment.', OrderErrorCode.ORDER_NOT_PAYABLE);
    if (payment.providerOrderId) return { providerOrderId: payment.providerOrderId, amountPaise: payment.amountPaise };

    const rp = await this.razorpay.createOrder({
      amountPaise: payment.amountPaise,
      receipt: order.orderNumber,
      notes: { orderId: order.id, orderNumber: order.orderNumber },
    });
    const res = await this.prisma.payment.updateMany({ where: { id: payment.id, providerOrderId: null }, data: { providerOrderId: rp.id } });
    if (res.count === 0) {
      const fresh = await this.prisma.payment.findUniqueOrThrow({ where: { id: payment.id }, select: { providerOrderId: true } });
      return { providerOrderId: fresh.providerOrderId!, amountPaise: payment.amountPaise };
    }
    return { providerOrderId: rp.id, amountPaise: payment.amountPaise };
  }

  /**
   * PlaceOrderResponse for an order owned by `user`. `payment` is filled for unpaid, unexpired
   * Razorpay orders. With `throwOnGatewayError: false` a Razorpay failure yields `payment: null`
   * (the client retries with POST /orders/:id/pay).
   */
  async buildPlaceOrderResponse(orderId: string, user: AuthUser, opts: { throwOnGatewayError: boolean }): Promise<PlaceOrderResponse> {
    const order = await this.views.detail(orderId, user.id);
    const payable =
      order.paymentMethod === 'RAZORPAY' &&
      isUnpaidStatus(order.status) &&
      (!order.expiresAt || Date.parse(order.expiresAt) > Date.now());
    if (!payable) return { order, payment: null };
    if (!(await this.razorpayEnabled())) {
      if (opts.throwOnGatewayError) await this.assertRazorpayAvailable();
      return { order, payment: null };
    }
    try {
      const rp = await this.ensureRazorpayOrder(orderId);
      return {
        order,
        payment: {
          provider: 'RAZORPAY',
          keyId: this.razorpay.keyId,
          razorpayOrderId: rp.providerOrderId,
          amountPaise: rp.amountPaise,
          currency: 'INR',
          name: BRAND.name,
          description: `Order ${order.orderNumber}`,
          prefill: { name: user.name, email: user.email, contact: user.phone ?? (order.shippingAddress.phone || null) },
        },
      };
    } catch (err) {
      if (opts.throwOnGatewayError) throw err;
      this.logger.warn(`Could not create Razorpay order for ${order.orderNumber}: ${(err as Error).message}`);
      return { order, payment: null };
    }
  }

  /** POST /orders/:id/pay — (re)open Razorpay Checkout for the caller's unpaid order. */
  async payOrder(user: AuthUser, orderId: string): Promise<PlaceOrderResponse> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId: user.id },
      select: { id: true, status: true, paymentMethod: true, expiresAt: true },
    });
    if (!order) throw AppException.notFound('Order');
    if (order.paymentMethod !== 'RAZORPAY') {
      throw AppException.conflict('This is a Cash on Delivery order — there is nothing to pay online.', OrderErrorCode.ORDER_NOT_PAYABLE);
    }
    if (!isUnpaidStatus(order.status)) {
      throw AppException.conflict(order.status === 'CANCELLED' ? 'This order was cancelled.' : 'This order is already paid.', OrderErrorCode.ORDER_NOT_PAYABLE);
    }
    if (order.expiresAt && order.expiresAt.getTime() <= Date.now()) {
      throw AppException.conflict('The time to pay for this order has run out. Please place a new order.', OrderErrorCode.ORDER_EXPIRED);
    }
    await this.assertRazorpayAvailable();
    return this.buildPlaceOrderResponse(orderId, user, { throwOnGatewayError: true });
  }

  // ── verification & capture ─────────────────────────────────────────────────

  /** POST /payments/razorpay/verify — Razorpay Checkout success handler. */
  async verify(user: AuthUser, input: { razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string }): Promise<PaymentVerifyResponse> {
    if (!this.razorpay.isConfigured) throw AppException.notConfigured('Razorpay');
    const valid = verifyCheckoutSignature(input.razorpayOrderId, input.razorpayPaymentId, input.razorpaySignature, this.config.env.RAZORPAY_KEY_SECRET);
    if (!valid) {
      throw AppException.badRequest(
        'We could not verify this payment. If money was deducted, it will be confirmed or refunded automatically.',
        ErrorCode.PAYMENT_VERIFICATION_FAILED,
      );
    }
    const payment = await this.prisma.payment.findUnique({
      where: { providerOrderId: input.razorpayOrderId },
      select: { id: true, orderId: true, amountPaise: true, order: { select: { userId: true, orderNumber: true } } },
    });
    if (!payment || payment.order.userId !== user.id) throw AppException.notFound('Order');

    let rp = await this.razorpay.fetchPayment(input.razorpayPaymentId);
    if (rp.id !== input.razorpayPaymentId || rp.order_id !== input.razorpayOrderId || rp.currency !== 'INR' || rp.amount !== payment.amountPaise) {
      this.logger.error(
        `Payment ${input.razorpayPaymentId} does not match order ${payment.order.orderNumber}: order_id=${rp.order_id} amount=${rp.amount} ${rp.currency}`,
      );
      if (rp.status === 'captured' && rp.order_id === input.razorpayOrderId) {
        await this.notifications.notifyAdmins('refunds.manage', {
          type: 'PAYMENT',
          title: 'Payment amount mismatch',
          body: `Razorpay payment ${rp.id} for order ${payment.order.orderNumber} was captured for ${formatINR(rp.amount)} ${rp.currency}; expected ${formatINR(payment.amountPaise)} INR. Investigate and refund if needed.`,
          data: { orderId: payment.orderId },
        });
      }
      throw AppException.badRequest('This payment does not match your order.', ErrorCode.PAYMENT_VERIFICATION_FAILED);
    }
    rp = await this.ensureCaptured(rp);
    if (rp.status !== 'captured') {
      if (rp.status === 'failed') {
        await this.handlePaymentFailed(rp);
        throw AppException.unprocessable('Your payment did not go through. Please try again.', ErrorCode.PAYMENT_FAILED);
      }
      throw AppException.unprocessable('Your payment is not complete yet. Please wait a moment and try again.', ErrorCode.PAYMENT_FAILED);
    }

    const { outcome } = await this.applyCapture(payment.id, rp);
    const order = await this.views.detail(payment.orderId, user.id);
    const refunded = outcome === 'REFUND_INITIATED' || outcome === 'DUPLICATE_REFUNDED' || order.status === 'CANCELLED';
    return refunded
      ? {
          status: 'REFUND_INITIATED',
          message:
            outcome === 'DUPLICATE_REFUNDED'
              ? 'This order was already paid, so this extra payment is being refunded to you.'
              : 'Your payment arrived after the order was cancelled, so it is being refunded to you.',
          order,
        }
      : { status: 'CONFIRMED', message: 'Payment received. Your order is confirmed.', order };
  }

  /** Capture an authorized payment (idempotent with a concurrent capture by the webhook). */
  async ensureCaptured(rp: RazorpayPayment): Promise<RazorpayPayment> {
    if (rp.status !== 'authorized') return rp;
    try {
      return await this.razorpay.capturePayment(rp.id, rp.amount, rp.currency || 'INR');
    } catch (err) {
      const again = await this.razorpay.fetchPayment(rp.id);
      if (again.status === 'captured') return again;
      throw err;
    }
  }

  /**
   * Apply a captured Razorpay payment to our Payment row. Idempotent and safe under concurrency
   * (verify, webhook and expiry job may all race here):
   *  - same payment id again → ALREADY_CAPTURED
   *  - another payment id on an already paid order → recorded as a duplicate and refunded in full
   *  - order already cancelled/expired → payment recorded, full refund issued
   *  - otherwise → CAPTURED + order confirmed (commissions snapshotted)
   */
  async applyCapture(paymentRowId: string, rp: RazorpayPayment): Promise<{ outcome: CaptureOutcome; orderId: string }> {
    const head = await this.prisma.payment.findUniqueOrThrow({ where: { id: paymentRowId }, select: { orderId: true } });
    const orderId = head.orderId;
    let result: { outcome: CaptureOutcome; change: StatusChange | null; duplicateRowId: string | null };
    try {
      result = await this.prisma.$transaction(async (tx) => {
        await lockOrder(tx, orderId);
        await lockPayment(tx, paymentRowId);
        const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentRowId } });
        if (payment.providerPaymentId === rp.id) return { outcome: 'ALREADY_CAPTURED' as const, change: null, duplicateRowId: null };
        if (payment.providerPaymentId) {
          const known = await tx.payment.findUnique({ where: { providerPaymentId: rp.id }, select: { id: true, orderId: true } });
          if (known) {
            if (known.orderId !== orderId) throw AppException.conflict('This payment has already been used for another order.', OrderErrorCode.PAYMENT_ALREADY_USED);
            return { outcome: 'DUPLICATE_REFUNDED' as const, change: null, duplicateRowId: null };
          }
          const dup = await tx.payment.create({
            data: {
              orderId, provider: 'RAZORPAY', status: 'CAPTURED', amountPaise: rp.amount, currency: rp.currency || 'INR',
              providerPaymentId: rp.id, method: rp.method ?? null, capturedAt: new Date(), failureReason: 'Duplicate payment for an already paid order',
            },
          });
          return { outcome: 'DUPLICATE_REFUNDED' as const, change: null, duplicateRowId: dup.id };
        }
        await tx.payment.update({
          where: { id: paymentRowId },
          data: { status: 'CAPTURED', providerPaymentId: rp.id, method: rp.method ?? null, capturedAt: new Date(), failureReason: null },
        });
        await tx.order.update({ where: { id: orderId }, data: { paymentStatus: 'CAPTURED' } });
        const items = await tx.orderItem.findMany({ where: { orderId }, select: { status: true } });
        if (items.every((i) => i.status === 'CANCELLED')) return { outcome: 'REFUND_INITIATED' as const, change: null, duplicateRowId: null };
        const change = await this.orderState.confirmOrder(tx, orderId);
        if (change) await incrementSoldCount(tx, orderId);
        return { outcome: 'CONFIRMED' as const, change, duplicateRowId: null };
      }, ORDER_TX);
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw AppException.conflict('This payment has already been used for another order.', OrderErrorCode.PAYMENT_ALREADY_USED);
      }
      throw err;
    }

    if (result.change) await this.orderState.publish(result.change);
    if (result.outcome === 'CONFIRMED' || result.outcome === 'REFUND_INITIATED') {
      // refunds anything already cancelled (the whole amount for an expired/cancelled order)
      await this.refunds.reconcileCancellations(orderId, 'Order was cancelled before the payment was confirmed');
    }
    if (result.duplicateRowId) await this.refunds.refundDuplicatePayment(result.duplicateRowId);
    return { outcome: result.outcome, orderId };
  }

  // ── webhook handlers ───────────────────────────────────────────────────────

  /** payment.captured / order.paid / payment.authorized */
  async handleWebhookPayment(entity: RazorpayPayment | undefined): Promise<WebhookOutcome> {
    if (!entity?.id) return { status: 'IGNORED', note: 'Missing payment entity' };
    const payment = entity.order_id
      ? await this.prisma.payment.findUnique({ where: { providerOrderId: entity.order_id }, select: { id: true, amountPaise: true, orderId: true } })
      : null;
    if (!payment) return { status: 'IGNORED', note: 'Unknown Razorpay order' };
    if (entity.currency !== 'INR' || entity.amount !== payment.amountPaise) {
      this.logger.error(`Webhook payment ${entity.id}: amount ${entity.amount} ${entity.currency} != ${payment.amountPaise} INR`);
      await this.notifications.notifyAdmins('refunds.manage', {
        type: 'PAYMENT',
        title: 'Payment amount mismatch',
        body: `Razorpay payment ${entity.id} (${formatINR(entity.amount)} ${entity.currency}) does not match the order amount ${formatINR(payment.amountPaise)}. It was not applied.`,
        data: { orderId: payment.orderId },
      });
      return { status: 'FAILED', note: 'Amount or currency mismatch' };
    }
    if (entity.status !== 'authorized' && entity.status !== 'captured') return { status: 'IGNORED', note: `Payment status ${entity.status}` };
    const captured = await this.ensureCaptured(entity);
    if (captured.status !== 'captured') return { status: 'IGNORED', note: `Payment status ${captured.status}` };
    await this.applyCapture(payment.id, captured);
    return { status: 'PROCESSED' };
  }

  /** payment.failed — mark the attempt failed; the customer may retry until the order expires. */
  async handlePaymentFailed(entity: RazorpayPayment | undefined): Promise<WebhookOutcome> {
    if (!entity?.id) return { status: 'IGNORED', note: 'Missing payment entity' };
    const payment = entity.order_id
      ? await this.prisma.payment.findUnique({ where: { providerOrderId: entity.order_id }, select: { id: true, orderId: true } })
      : null;
    if (!payment) return { status: 'IGNORED', note: 'Unknown Razorpay order' };
    const reason = (entity.error_description || entity.error_code || 'Payment failed').slice(0, 300);

    const res = await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, payment.orderId);
      await lockPayment(tx, payment.id);
      const p = await tx.payment.findUniqueOrThrow({ where: { id: payment.id } });
      if (p.capturedAt) return null; // a later attempt already succeeded
      await tx.payment.update({ where: { id: p.id }, data: { status: 'FAILED', failureReason: reason, method: entity.method ?? p.method } });
      const order = await tx.order.findUniqueOrThrow({ where: { id: payment.orderId }, select: { status: true, orderNumber: true, userId: true, expiresAt: true } });
      if (!isUnpaidStatus(order.status)) return null;
      await tx.order.update({ where: { id: payment.orderId }, data: { paymentStatus: 'FAILED' } });
      const pending = await tx.orderItem.findMany({ where: { orderId: payment.orderId, status: 'PENDING_PAYMENT' }, select: { id: true } });
      if (pending.length > 0) {
        await this.orderState.transitionItems(tx, { itemIds: pending.map((i) => i.id), to: 'PAYMENT_FAILED', actor: 'SYSTEM', note: reason });
      }
      return order;
    }, ORDER_TX);

    if (res) {
      const until = res.expiresAt
        ? ` until ${res.expiresAt.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}`
        : '';
      await this.notifications.notify(res.userId, {
        type: 'PAYMENT',
        title: 'Payment failed',
        body: `Your payment for order ${res.orderNumber} didn't go through. You can retry from My Orders${until}.`,
        data: { orderId: payment.orderId, orderNumber: res.orderNumber, url: `/account/orders/${payment.orderId}` },
      });
    }
    return { status: 'PROCESSED' };
  }

  // ── expiry ─────────────────────────────────────────────────────────────────

  /**
   * Expire one unpaid online order: first ask Razorpay whether it was paid after all (then confirm);
   * otherwise cancel every unpaid item, release stock, undo the coupon redemption and fail the payment.
   * If Razorpay can't be reached the order is left alone until the next run.
   */
  async expireOrder(orderId: string, now = new Date()): Promise<ExpiryOutcome> {
    const payment = await this.prisma.payment.findFirst({
      where: { orderId, provider: 'RAZORPAY' },
      orderBy: { createdAt: 'asc' },
      select: { id: true, providerOrderId: true, amountPaise: true },
    });
    if (payment?.providerOrderId && this.razorpay.isConfigured) {
      let attempts: RazorpayPayment[];
      try {
        attempts = await this.razorpay.fetchOrderPayments(payment.providerOrderId);
      } catch (err) {
        this.logger.warn(`Expiry: cannot check Razorpay order ${payment.providerOrderId}: ${(err as Error).message}`);
        return 'SKIPPED';
      }
      const paid =
        attempts.find((p) => p.status === 'captured' && p.amount === payment.amountPaise && p.currency === 'INR') ??
        attempts.find((p) => p.status === 'authorized' && p.amount === payment.amountPaise && p.currency === 'INR');
      if (paid) {
        try {
          const captured = await this.ensureCaptured(paid);
          if (captured.status === 'captured') {
            await this.applyCapture(payment.id, captured);
            return 'CONFIRMED';
          }
        } catch (err) {
          this.logger.warn(`Expiry: capture of ${paid.id} failed: ${(err as Error).message}`);
          return 'SKIPPED';
        }
      }
    }

    const res = await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, orderId);
      const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true, expiresAt: true } });
      if (!isUnpaidStatus(order.status) || !order.expiresAt || order.expiresAt.getTime() > now.getTime()) return null;
      const items = await tx.orderItem.findMany({
        where: { orderId, status: { in: ['PENDING_PAYMENT', 'PAYMENT_FAILED'] } },
        select: { id: true, variantId: true, quantity: true },
      });
      if (items.length === 0) return null;
      const change = await this.orderState.transitionItems(tx, {
        itemIds: items.map((i) => i.id), to: 'CANCELLED', actor: 'SYSTEM', note: 'Payment not completed',
      });
      await this.inventory.release(tx, items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })), 'ORDER_EXPIRED', orderId);
      await undoCouponRedemption(tx, orderId);
      await tx.payment.updateMany({ where: { orderId, capturedAt: null, failureReason: null }, data: { failureReason: 'Payment not completed in time' } });
      await tx.payment.updateMany({ where: { orderId, capturedAt: null }, data: { status: 'FAILED' } });
      await tx.order.update({ where: { id: orderId }, data: { paymentStatus: 'FAILED' } });
      return { change, itemIds: items.map((i) => i.id) };
    }, ORDER_TX);
    if (!res) return 'SKIPPED';
    await this.events.emit('order.items_cancelled', { orderId, itemIds: res.itemIds, reason: 'Payment not completed', actor: 'SYSTEM' });
    await this.orderState.publish(res.change);
    return 'EXPIRED';
  }

  // ── COD ────────────────────────────────────────────────────────────────────

  /** Mark a COD payment collected once every active item has been delivered. Idempotent. */
  async recordCodCollection(orderId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, orderId);
      const order = await tx.order.findUnique({
        where: { id: orderId },
        select: {
          paymentMethod: true, paymentStatus: true, shippingPaise: true, codFeePaise: true,
          items: { select: { status: true, netPaise: true } },
          payments: { orderBy: { createdAt: 'asc' }, take: 1, select: { id: true, capturedAt: true } },
        },
      });
      if (!order || order.paymentMethod !== 'COD') return;
      const active = order.items.filter((i) => i.status !== 'CANCELLED');
      if (active.length === 0 || active.some((i) => !POST_DELIVERY_STATUSES.includes(i.status))) return;
      const payment = order.payments[0];
      if (!payment || payment.capturedAt) return;
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: 'CAPTURED', capturedAt: new Date(), amountPaise: codCollectedPaise(order.items, order) },
      });
      if (order.paymentStatus === 'PENDING') await tx.order.update({ where: { id: orderId }, data: { paymentStatus: 'CAPTURED' } });
    }, ORDER_TX);
  }
}
