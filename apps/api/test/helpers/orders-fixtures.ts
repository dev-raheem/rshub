import { createHmac } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { OrderStatus } from '@rshub/shared';
import request from 'supertest';
import { DomainEvents } from '../../src/common/events/domain-events.js';
import type { PrismaService } from '../../src/common/prisma/prisma.service.js';
import { OrderStateService } from '../../src/modules/order-state/order-state.service.js';
import {
  RAZORPAY_GATEWAY,
  RazorpayApiError,
  type RazorpayGateway,
  type RazorpayNotes,
  type RazorpayOrder,
  type RazorpayPayment,
  type RazorpayRefund,
} from '../../src/modules/payments/razorpay.gateway.js';
import type { BearerClient } from './clients.js';
import { createAddress, createProduct, createSeller, loginBearer, userClient } from './factories.js';
import type { TestApp } from './app.js';

/** Fixtures for the checkout / orders / payments / returns e2e suites. */

export const RAZORPAY_TEST_SECRET = 'e2e_razorpay_secret';
export const RAZORPAY_TEST_WEBHOOK_SECRET = 'e2e_webhook_secret';

let seq = 0;
const uniq = () => `${Date.now().toString(36)}${(seq++).toString(36)}`;

export function checkoutSignature(razorpayOrderId: string, razorpayPaymentId: string, secret = RAZORPAY_TEST_SECRET): string {
  return createHmac('sha256', secret).update(`${razorpayOrderId}|${razorpayPaymentId}`).digest('hex');
}

export function webhookSignature(rawBody: string, secret = RAZORPAY_TEST_WEBHOOK_SECRET): string {
  return createHmac('sha256', secret).update(rawBody).digest('hex');
}

/**
 * In-memory Razorpay. Installed over the real gateway instance (same object the services hold), so no
 * HTTP call ever leaves the test process.
 */
export class FakeRazorpay {
  readonly orders = new Map<string, RazorpayOrder>();
  readonly payments = new Map<string, RazorpayPayment>();
  readonly refunds = new Map<string, RazorpayRefund>();
  readonly calls = { createOrder: 0, capturePayment: 0, createRefund: 0, fetchOrderPayments: 0 };
  /** make the next createOrder calls fail (simulates a Razorpay outage) */
  failCreateOrder = 0;
  failCreateRefund = 0;
  /** status a newly created refund reports ('pending' like the real API, or 'processed') */
  refundStatus: RazorpayRefund['status'] = 'pending';

  install(app: NestExpressApplication): this {
    const gw = app.get<RazorpayGateway>(RAZORPAY_GATEWAY);
    Object.assign(gw, {
      createOrder: (input: { amountPaise: number; receipt: string; notes?: RazorpayNotes }) => this.createOrder(input),
      fetchPayment: (id: string) => this.fetchPayment(id),
      capturePayment: (id: string, amount: number) => this.capturePayment(id, amount),
      fetchOrderPayments: (orderId: string) => this.fetchOrderPayments(orderId),
      createRefund: (paymentId: string, input: { amountPaise: number; notes?: RazorpayNotes; receipt?: string }) => this.createRefund(paymentId, input),
      fetchRefund: (id: string) => this.fetchRefund(id),
      fetchPaymentRefunds: (paymentId: string) => Promise.resolve([...this.refunds.values()].filter((r) => r.payment_id === paymentId)),
    });
    return this;
  }

  reset(): void {
    this.orders.clear();
    this.payments.clear();
    this.refunds.clear();
    Object.assign(this.calls, { createOrder: 0, capturePayment: 0, createRefund: 0, fetchOrderPayments: 0 });
    this.failCreateOrder = 0;
    this.failCreateRefund = 0;
    this.refundStatus = 'pending';
  }

  /** The customer completes Razorpay Checkout for `razorpayOrderId`. */
  pay(razorpayOrderId: string, opts: { amount?: number; status?: RazorpayPayment['status']; currency?: string; method?: string } = {}): RazorpayPayment {
    const order = this.orders.get(razorpayOrderId);
    if (!order) throw new Error(`fake razorpay: unknown order ${razorpayOrderId}`);
    const payment: RazorpayPayment = {
      id: `pay_${uniq()}`,
      entity: 'payment',
      amount: opts.amount ?? order.amount,
      currency: opts.currency ?? 'INR',
      status: opts.status ?? 'captured',
      order_id: razorpayOrderId,
      method: opts.method ?? 'upi',
      captured: (opts.status ?? 'captured') === 'captured',
      error_code: opts.status === 'failed' ? 'BAD_REQUEST_ERROR' : null,
      error_description: opts.status === 'failed' ? 'Payment declined by bank' : null,
    };
    this.payments.set(payment.id, payment);
    return payment;
  }

  private async createOrder(input: { amountPaise: number; receipt: string; notes?: RazorpayNotes }): Promise<RazorpayOrder> {
    this.calls.createOrder++;
    if (this.failCreateOrder > 0) {
      this.failCreateOrder--;
      throw new RazorpayApiError('The payment gateway is having trouble right now. Please try again.', 503, 'SERVER_ERROR', 'Simulated outage');
    }
    const order: RazorpayOrder = {
      id: `order_${uniq()}`,
      entity: 'order',
      amount: input.amountPaise,
      amount_paid: 0,
      amount_due: input.amountPaise,
      currency: 'INR',
      receipt: input.receipt,
      status: 'created',
      notes: input.notes ?? {},
      created_at: Math.floor(Date.now() / 1000),
    };
    this.orders.set(order.id, order);
    return order;
  }

  private async fetchPayment(id: string): Promise<RazorpayPayment> {
    const p = this.payments.get(id);
    if (!p) throw new RazorpayApiError('The payment gateway rejected the request.', 400, 'BAD_REQUEST_ERROR', 'The id provided does not exist');
    return { ...p };
  }

  private async capturePayment(id: string, amount: number): Promise<RazorpayPayment> {
    this.calls.capturePayment++;
    const p = this.payments.get(id);
    if (!p || p.status !== 'authorized' || p.amount !== amount) {
      throw new RazorpayApiError('The payment gateway rejected the request.', 400, 'BAD_REQUEST_ERROR', 'This payment has already been captured');
    }
    p.status = 'captured';
    p.captured = true;
    return { ...p };
  }

  private async fetchOrderPayments(orderId: string): Promise<RazorpayPayment[]> {
    this.calls.fetchOrderPayments++;
    return [...this.payments.values()].filter((p) => p.order_id === orderId).map((p) => ({ ...p }));
  }

  private async createRefund(paymentId: string, input: { amountPaise: number; notes?: RazorpayNotes; receipt?: string }): Promise<RazorpayRefund> {
    this.calls.createRefund++;
    if (this.failCreateRefund > 0) {
      this.failCreateRefund--;
      throw new RazorpayApiError('The payment gateway rejected the request.', 400, 'BAD_REQUEST_ERROR', 'Simulated refund failure');
    }
    const p = this.payments.get(paymentId);
    if (!p || p.status !== 'captured') throw new RazorpayApiError('The payment gateway rejected the request.', 400, 'BAD_REQUEST_ERROR', 'Payment not captured');
    const already = [...this.refunds.values()].filter((r) => r.payment_id === paymentId && r.status !== 'failed').reduce((s, r) => s + r.amount, 0);
    if (already + input.amountPaise > p.amount) {
      throw new RazorpayApiError('The payment gateway rejected the request.', 400, 'BAD_REQUEST_ERROR', 'The refund amount exceeds the captured amount');
    }
    const refund: RazorpayRefund = {
      id: `rfnd_${uniq()}`,
      entity: 'refund',
      payment_id: paymentId,
      amount: input.amountPaise,
      currency: 'INR',
      status: this.refundStatus,
      notes: input.notes ?? {},
      receipt: input.receipt ?? null,
    };
    this.refunds.set(refund.id, refund);
    return { ...refund };
  }

  private async fetchRefund(id: string): Promise<RazorpayRefund> {
    const r = this.refunds.get(id);
    if (!r) throw new RazorpayApiError('The payment gateway rejected the request.', 400, 'BAD_REQUEST_ERROR', 'The id provided does not exist');
    return { ...r };
  }
}

/** POST a signed Razorpay webhook. */
export function sendWebhook(t: TestApp, event: string, payload: object, opts: { eventId?: string | null; signature?: string } = {}) {
  const body = JSON.stringify({ entity: 'event', account_id: 'acc_test', event, contains: Object.keys(payload), payload, created_at: Math.floor(Date.now() / 1000) });
  let req = t
    .http()
    .post('/api/v1/webhooks/razorpay')
    .set('Content-Type', 'application/json')
    .set('X-Razorpay-Signature', opts.signature ?? webhookSignature(body));
  if (opts.eventId !== null) req = req.set('X-Razorpay-Event-Id', opts.eventId ?? `evt_${uniq()}`);
  return req.send(body);
}

/** A seller with one ACTIVE product (one variant) and stock. */
export async function createShop(
  prisma: PrismaService,
  opts: { pricePaise?: number; mrpPaise?: number; stock?: number; state?: string; isCodAvailable?: boolean; gstRateBps?: number } = {},
) {
  const { seller, user } = await createSeller(prisma, { state: opts.state ?? 'MH' });
  const { product, variants } = await createProduct(prisma, seller.id, {
    pricePaise: opts.pricePaise ?? 100_000,
    mrpPaise: opts.mrpPaise ?? 120_000,
    stock: opts.stock ?? 10,
    isCodAvailable: opts.isCodAvailable,
    gstRateBps: opts.gstRateBps,
  });
  return { seller, sellerUser: user, product, variant: variants[0]! };
}

/** A customer with a default address and a logged-in Bearer client. */
export async function createCustomer(app: NestExpressApplication, prisma: PrismaService, state = 'MH') {
  const { user, client } = await userClient(app, prisma);
  const address = await createAddress(prisma, user.id, state);
  return { user, client, address };
}

/** Put lines in the customer's server cart (directly in the DB; the cart module isn't loaded). */
export async function fillCart(prisma: PrismaService, userId: string, lines: { variantId: string; quantity: number }[], couponCode: string | null = null) {
  const cart = await prisma.cart.upsert({ where: { userId }, create: { userId, couponCode }, update: { couponCode } });
  for (const l of lines) {
    await prisma.cartItem.upsert({
      where: { cartId_variantId: { cartId: cart.id, variantId: l.variantId } },
      create: { cartId: cart.id, variantId: l.variantId, quantity: l.quantity },
      update: { quantity: l.quantity },
    });
  }
  return cart;
}

export function placeOrder(client: BearerClient, body: Record<string, unknown>, key: string | null = `key-${uniq()}`) {
  const req = client.post('/api/v1/orders', body);
  return key === null ? req : req.set('Idempotency-Key', key);
}

const FORWARD: OrderStatus[] = ['PROCESSING', 'PACKED', 'SHIPPED', 'DELIVERED'];

/**
 * Drive every active item of a confirmed order to DELIVERED through OrderStateService (what the
 * fulfilment workstream does), then emit `shipment.delivered` like fulfilment would.
 */
export async function deliverOrder(t: TestApp, orderId: string): Promise<void> {
  const orderState = t.app.get(OrderStateService);
  for (const to of FORWARD) {
    await t.prisma.$transaction(async (tx) => {
      const items = await tx.orderItem.findMany({ where: { orderId, status: { notIn: ['CANCELLED', to] } }, select: { id: true } });
      if (items.length) await orderState.transitionItems(tx, { itemIds: items.map((i) => i.id), to, actor: 'SYSTEM' });
    });
  }
  const events = t.app.get(DomainEvents);
  const shipments = await t.prisma.shipment.findMany({ where: { orderId, status: 'DELIVERED' }, select: { id: true, sellerId: true } });
  for (const s of shipments) await events.emit('shipment.delivered', { orderId, shipmentId: s.id, sellerId: s.sellerId });
}

/** A Bearer client for a staff member with the given admin role(s). */
export async function staffClient(app: NestExpressApplication, prisma: PrismaService, roles: string[]) {
  const { user, client } = await userClient(app, prisma, roles);
  return { user, client };
}

export async function sellerOwnerClient(app: NestExpressApplication, user: { email: string | null }) {
  return loginBearer(app, user.email!);
}

export async function stockOf(prisma: PrismaService, variantId: string): Promise<number> {
  return (await prisma.inventory.findUniqueOrThrow({ where: { variantId } })).stock;
}

export { request };

/** Place a RAZORPAY order for the customer's cart and pay it via Razorpay Checkout + /payments/razorpay/verify. */
export async function placePaidOrder(
  rzp: FakeRazorpay,
  c: { user: { id: string }; client: BearerClient; address: { id: string } },
  prisma: PrismaService,
  lines: { variantId: string; quantity: number }[],
  couponCode: string | null = null,
) {
  await fillCart(prisma, c.user.id, lines, couponCode);
  const placed = await placeOrder(c.client, { addressId: c.address.id, paymentMethod: 'RAZORPAY' });
  if (placed.status !== 201) throw new Error(`place order failed: ${placed.status} ${JSON.stringify(placed.body)}`);
  const rpOrderId = placed.body.payment.razorpayOrderId as string;
  const payment = rzp.pay(rpOrderId);
  const verified = await c.client.post('/api/v1/payments/razorpay/verify', {
    razorpayOrderId: rpOrderId,
    razorpayPaymentId: payment.id,
    razorpaySignature: checkoutSignature(rpOrderId, payment.id),
  });
  if (verified.status !== 200) throw new Error(`verify failed: ${verified.status} ${JSON.stringify(verified.body)}`);
  return { order: verified.body.order as import('@rshub/shared').OrderDetail, razorpayPaymentId: payment.id, razorpayOrderId: rpOrderId };
}

/** Place a COD order for the given lines. */
export async function placeCodOrder(
  c: { user: { id: string }; client: BearerClient; address: { id: string } },
  prisma: PrismaService,
  lines: { variantId: string; quantity: number }[],
  couponCode: string | null = null,
) {
  await fillCart(prisma, c.user.id, lines, couponCode);
  const res = await placeOrder(c.client, { addressId: c.address.id, paymentMethod: 'COD' });
  if (res.status !== 201) throw new Error(`place order failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.order as import('@rshub/shared').OrderDetail;
}
