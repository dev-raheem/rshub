import type { PlaceOrderResponse } from '@rshub/shared';
import { CheckoutModule } from '../src/modules/checkout/checkout.module.js';
import { OrdersModule } from '../src/modules/orders/orders.module.js';
import { PaymentExpiryJob } from '../src/modules/payments/payment-expiry.job.js';
import { PaymentsModule } from '../src/modules/payments/payments.module.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createCoupon } from './helpers/cart-fixtures.js';
import {
  checkoutSignature,
  createCustomer,
  createShop,
  FakeRazorpay,
  fillCart,
  placeOrder,
  sendWebhook,
  stockOf,
} from './helpers/orders-fixtures.js';

type Customer = Awaited<ReturnType<typeof createCustomer>>;

describe('Payments: Razorpay verify, webhooks, expiry (e2e)', () => {
  let t: TestApp;
  const rzp = new FakeRazorpay();

  beforeAll(async () => {
    t = await createTestApp({ features: [CheckoutModule, OrdersModule, PaymentsModule] });
    await t.reset();
    rzp.install(t.app);
  });
  afterAll(async () => t.close());
  beforeEach(() => rzp.reset());

  async function placeOnline(c: Customer, variantId: string, qty = 1, couponCode: string | null = null): Promise<PlaceOrderResponse> {
    await fillCart(t.prisma, c.user.id, [{ variantId, quantity: qty }], couponCode);
    const res = await placeOrder(c.client, { addressId: c.address.id, paymentMethod: 'RAZORPAY' }).expect(201);
    return res.body as PlaceOrderResponse;
  }

  function verifyBody(razorpayOrderId: string, razorpayPaymentId: string, signature = checkoutSignature(razorpayOrderId, razorpayPaymentId)) {
    return { razorpayOrderId, razorpayPaymentId, razorpaySignature: signature };
  }

  it('verify: rejects a bad signature, other users and amount mismatches; confirms a valid payment once', async () => {
    const shop = await createShop(t.prisma, { pricePaise: 50_000, stock: 5 });
    const c = await createCustomer(t.app, t.prisma);
    const placed = await placeOnline(c, shop.variant.id);
    const rpOrderId = placed.payment!.razorpayOrderId;

    // forged signature
    const p0 = rzp.pay(rpOrderId);
    const bad = await c.client.post('/api/v1/payments/razorpay/verify', verifyBody(rpOrderId, p0.id, 'deadbeef'.repeat(8))).expect(400);
    expect(bad.body.code).toBe('PAYMENT_VERIFICATION_FAILED');
    // signature made with the wrong secret
    await c.client.post('/api/v1/payments/razorpay/verify', verifyBody(rpOrderId, p0.id, checkoutSignature(rpOrderId, p0.id, 'wrong'))).expect(400);

    // someone else can't verify against this order
    const other = await createCustomer(t.app, t.prisma);
    await other.client.post('/api/v1/payments/razorpay/verify', verifyBody(rpOrderId, p0.id)).expect(404);

    // amount mismatch (paid less than the order total)
    const cheap = rzp.pay(rpOrderId, { amount: 100 });
    const mismatch = await c.client.post('/api/v1/payments/razorpay/verify', verifyBody(rpOrderId, cheap.id)).expect(400);
    expect(mismatch.body.code).toBe('PAYMENT_VERIFICATION_FAILED');
    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: placed.order.id } })).status).toBe('PENDING_PAYMENT');

    // valid
    const ok = await c.client.post('/api/v1/payments/razorpay/verify', verifyBody(rpOrderId, p0.id)).expect(200);
    expect(ok.body).toMatchObject({ status: 'CONFIRMED', order: { id: placed.order.id, status: 'CONFIRMED', paymentStatus: 'CAPTURED', expiresAt: null } });
    const payment = await t.prisma.payment.findFirstOrThrow({ where: { orderId: placed.order.id } });
    expect(payment).toMatchObject({ status: 'CAPTURED', providerPaymentId: p0.id, method: 'upi', capturedAt: expect.any(Date) });
    expect(await t.prisma.commission.count({ where: { orderItem: { orderId: placed.order.id } } })).toBe(1);
    expect(await stockOf(t.prisma, shop.variant.id)).toBe(4);

    // replay is idempotent
    const replay = await c.client.post('/api/v1/payments/razorpay/verify', verifyBody(rpOrderId, p0.id)).expect(200);
    expect(replay.body.status).toBe('CONFIRMED');
    expect(await t.prisma.payment.count({ where: { orderId: placed.order.id } })).toBe(1);
    expect(await t.prisma.commission.count({ where: { orderItem: { orderId: placed.order.id } } })).toBe(1);
    expect(await t.prisma.refund.count({ where: { orderId: placed.order.id } })).toBe(0);
    expect((await t.prisma.product.findUniqueOrThrow({ where: { id: shop.product.id } })).soldCount).toBe(1);

    // /pay is refused now that it's paid
    const paid = await c.client.post(`/api/v1/orders/${placed.order.id}/pay`).expect(409);
    expect(paid.body.code).toBe('ORDER_NOT_PAYABLE');
  });

  it('verify: a Razorpay payment id can never be applied to another order', async () => {
    const shop = await createShop(t.prisma, { pricePaise: 30_000, stock: 5 });
    const c = await createCustomer(t.app, t.prisma);
    const first = await placeOnline(c, shop.variant.id);
    const second = await placeOnline(c, shop.variant.id);
    const p = rzp.pay(first.payment!.razorpayOrderId);
    await c.client.post('/api/v1/payments/razorpay/verify', verifyBody(first.payment!.razorpayOrderId, p.id)).expect(200);

    // reuse the paid payment id with the second order's Razorpay order id (signature is valid for that pair)
    const reuse = await c.client.post('/api/v1/payments/razorpay/verify', verifyBody(second.payment!.razorpayOrderId, p.id)).expect(400);
    expect(reuse.body.code).toBe('PAYMENT_VERIFICATION_FAILED'); // Razorpay says the payment belongs to another order
    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: second.order.id } })).status).toBe('PENDING_PAYMENT');

    // even if Razorpay data were inconsistent, the unique providerPaymentId blocks a second application
    rzp.payments.get(p.id)!.order_id = second.payment!.razorpayOrderId;
    const dup = await c.client.post('/api/v1/payments/razorpay/verify', verifyBody(second.payment!.razorpayOrderId, p.id)).expect(409);
    expect(dup.body.code).toBe('PAYMENT_ALREADY_USED');
    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: second.order.id } })).status).toBe('PENDING_PAYMENT');
  });

  it('verify: an authorized payment is captured first', async () => {
    const shop = await createShop(t.prisma, { pricePaise: 20_000, stock: 5 });
    const c = await createCustomer(t.app, t.prisma);
    const placed = await placeOnline(c, shop.variant.id);
    const p = rzp.pay(placed.payment!.razorpayOrderId, { status: 'authorized' });
    const res = await c.client.post('/api/v1/payments/razorpay/verify', verifyBody(placed.payment!.razorpayOrderId, p.id)).expect(200);
    expect(res.body.status).toBe('CONFIRMED');
    expect(rzp.calls.capturePayment).toBe(1);
    expect(rzp.payments.get(p.id)!.status).toBe('captured');
  });

  it('webhook: signature required, deliveries deduplicated, unknown events ignored, payment.captured confirms (idempotent with verify)', async () => {
    const shop = await createShop(t.prisma, { pricePaise: 40_000, stock: 5 });
    const c = await createCustomer(t.app, t.prisma);
    const placed = await placeOnline(c, shop.variant.id);
    const p = rzp.pay(placed.payment!.razorpayOrderId);
    const payload = { payment: { entity: rzp.payments.get(p.id) } };

    const forged = await sendWebhook(t, 'payment.captured', payload, { signature: 'f'.repeat(64) }).expect(400);
    expect(forged.body.code).toBe('INVALID_SIGNATURE');
    await t
      .http()
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ event: 'payment.captured', payload }))
      .expect(400);
    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: placed.order.id } })).status).toBe('PENDING_PAYMENT');

    const unknown = await sendWebhook(t, 'subscription.charged', {}).expect(200);
    expect(unknown.body.status).toBe('IGNORED');

    const r1 = await sendWebhook(t, 'payment.captured', payload, { eventId: 'evt_cap_1' }).expect(200);
    expect(r1.body.status).toBe('PROCESSED');
    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: placed.order.id } })).status).toBe('CONFIRMED');
    const dup = await sendWebhook(t, 'payment.captured', payload, { eventId: 'evt_cap_1' }).expect(200);
    expect(dup.body.status).toBe('DUPLICATE');
    // order.paid for the same payment (new event id) is a no-op
    await sendWebhook(t, 'order.paid', payload).expect(200);
    // and so is the client's verify call arriving late
    const late = await c.client.post('/api/v1/payments/razorpay/verify', verifyBody(placed.payment!.razorpayOrderId, p.id)).expect(200);
    expect(late.body.status).toBe('CONFIRMED');

    expect(await t.prisma.payment.count({ where: { orderId: placed.order.id } })).toBe(1);
    expect(await t.prisma.commission.count({ where: { orderItem: { orderId: placed.order.id } } })).toBe(1);
    const events = await t.prisma.webhookEvent.findMany({ where: { provider: 'razorpay', eventId: 'evt_cap_1' } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ eventType: 'payment.captured', status: 'PROCESSED' });

    // no event id header: deduplicated by payload hash
    const body = { refund: { entity: { id: 'rfnd_unknown', entity: 'refund', payment_id: 'pay_x', amount: 1, currency: 'INR', status: 'processed', notes: {} } } };
    const h1 = await sendWebhook(t, 'refund.processed', body, { eventId: null }).expect(200);
    expect(h1.body.status).toBe('IGNORED');
  });

  it('webhook: payment.authorized captures; amount mismatches are not applied', async () => {
    const shop = await createShop(t.prisma, { pricePaise: 25_000, stock: 5 });
    const c = await createCustomer(t.app, t.prisma);
    const placed = await placeOnline(c, shop.variant.id);

    const short = rzp.pay(placed.payment!.razorpayOrderId, { amount: 500 });
    const mm = await sendWebhook(t, 'payment.captured', { payment: { entity: short } }).expect(200);
    expect(mm.body.status).toBe('FAILED');
    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: placed.order.id } })).status).toBe('PENDING_PAYMENT');

    const auth = rzp.pay(placed.payment!.razorpayOrderId, { status: 'authorized' });
    const res = await sendWebhook(t, 'payment.authorized', { payment: { entity: auth } }).expect(200);
    expect(res.body.status).toBe('PROCESSED');
    expect(rzp.calls.capturePayment).toBe(1);
    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: placed.order.id } })).status).toBe('CONFIRMED');
  });

  it('webhook: payment.failed marks the attempt failed; the customer can retry and pay', async () => {
    const shop = await createShop(t.prisma, { pricePaise: 35_000, stock: 5 });
    const c = await createCustomer(t.app, t.prisma);
    const placed = await placeOnline(c, shop.variant.id);
    const rpOrderId = placed.payment!.razorpayOrderId;

    const failed = rzp.pay(rpOrderId, { status: 'failed' });
    const res = await sendWebhook(t, 'payment.failed', { payment: { entity: failed } }).expect(200);
    expect(res.body.status).toBe('PROCESSED');
    const detail = (await c.client.get(`/api/v1/orders/${placed.order.id}`).expect(200)).body;
    expect(detail).toMatchObject({ status: 'PAYMENT_FAILED', paymentStatus: 'FAILED', canCancel: true });
    expect(detail.items[0].status).toBe('PAYMENT_FAILED');
    const payment = await t.prisma.payment.findFirstOrThrow({ where: { orderId: placed.order.id } });
    expect(payment).toMatchObject({ status: 'FAILED', failureReason: 'Payment declined by bank' });
    expect(await t.prisma.notification.count({ where: { userId: c.user.id, title: 'Payment failed' } })).toBe(1);

    // retry
    const again = await c.client.post(`/api/v1/orders/${placed.order.id}/pay`).expect(200);
    expect(again.body.payment.razorpayOrderId).toBe(rpOrderId);
    const ok = rzp.pay(rpOrderId);
    const v = await c.client.post('/api/v1/payments/razorpay/verify', verifyBody(rpOrderId, ok.id)).expect(200);
    expect(v.body.order).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'CAPTURED' });
    expect(v.body.order.items[0].status).toBe('CONFIRMED');

    // a late failure for an earlier attempt doesn't undo the capture
    await sendWebhook(t, 'payment.failed', { payment: { entity: failed } }).expect(200);
    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: placed.order.id } })).status).toBe('CONFIRMED');
  });

  it('expiry job: releases stock, gives back the coupon and fails the payment; a captured payment confirms instead', async () => {
    const shop = await createShop(t.prisma, { pricePaise: 60_000, stock: 5 });
    const coupon = await createCoupon(t.prisma, { type: 'FLAT', value: 5_000, usageLimit: 10 });
    const c = await createCustomer(t.app, t.prisma);
    const unpaid = await placeOnline(c, shop.variant.id, 2, coupon.code);
    expect(unpaid.order.summary.couponDiscountPaise).toBe(5_000);
    expect((await t.prisma.coupon.findUniqueOrThrow({ where: { id: coupon.id } })).usedCount).toBe(1);
    expect(await stockOf(t.prisma, shop.variant.id)).toBe(3);

    const c2 = await createCustomer(t.app, t.prisma);
    const paidLate = await placeOnline(c2, shop.variant.id, 1);
    rzp.pay(paidLate.payment!.razorpayOrderId); // paid at Razorpay, but neither verify nor webhook reached us
    expect(await stockOf(t.prisma, shop.variant.id)).toBe(2);

    const job = t.app.get(PaymentExpiryJob);
    // nothing due yet
    expect(await job.runExpiry()).toMatchObject({ checked: 0 });

    const later = new Date(Date.now() + 31 * 60_000);
    const res = (await job.runExpiry(later))!;
    // (unpaid orders left over by earlier tests in this file are expired too)
    expect(res.confirmed).toBe(1);
    expect(res.expired).toBeGreaterThanOrEqual(1);
    expect(res.skipped).toBe(0);

    const expired = (await c.client.get(`/api/v1/orders/${unpaid.order.id}`).expect(200)).body;
    expect(expired).toMatchObject({ status: 'CANCELLED', paymentStatus: 'FAILED', canCancel: false });
    expect(expired.items.every((i: { status: string }) => i.status === 'CANCELLED')).toBe(true);
    expect(await stockOf(t.prisma, shop.variant.id)).toBe(4);
    expect((await t.prisma.coupon.findUniqueOrThrow({ where: { id: coupon.id } })).usedCount).toBe(0);
    expect(await t.prisma.couponRedemption.count({ where: { orderId: unpaid.order.id } })).toBe(0);
    expect(await t.prisma.payment.findFirstOrThrow({ where: { orderId: unpaid.order.id } })).toMatchObject({ status: 'FAILED' });
    expect(await t.prisma.inventoryLog.count({ where: { referenceId: unpaid.order.id, reason: 'ORDER_EXPIRED' } })).toBeGreaterThan(0);

    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: paidLate.order.id } })).status).toBe('CONFIRMED');

    // /pay after expiry is refused
    const exp = await c.client.post(`/api/v1/orders/${unpaid.order.id}/pay`).expect(409);
    expect(exp.body.code).toBe('ORDER_NOT_PAYABLE');

    // running again is a no-op
    expect(await job.runExpiry(later)).toMatchObject({ checked: 0 });
  });

  it('a capture arriving after the order expired is refunded automatically (and only once)', async () => {
    const shop = await createShop(t.prisma, { pricePaise: 45_000, stock: 5 });
    const c = await createCustomer(t.app, t.prisma);
    const placed = await placeOnline(c, shop.variant.id);
    const rpOrderId = placed.payment!.razorpayOrderId;
    await t.app.get(PaymentExpiryJob).runExpiry(new Date(Date.now() + 31 * 60_000));
    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: placed.order.id } })).status).toBe('CANCELLED');

    const p = rzp.pay(rpOrderId);
    const res = await c.client.post('/api/v1/payments/razorpay/verify', verifyBody(rpOrderId, p.id)).expect(200);
    expect(res.body.status).toBe('REFUND_INITIATED');
    expect(res.body.order.status).toBe('CANCELLED');
    await sendWebhook(t, 'payment.captured', { payment: { entity: rzp.payments.get(p.id) } }).expect(200);
    await c.client.post('/api/v1/payments/razorpay/verify', verifyBody(rpOrderId, p.id)).expect(200);

    const refunds = await t.prisma.refund.findMany({ where: { orderId: placed.order.id } });
    expect(refunds).toHaveLength(1);
    expect(refunds[0]).toMatchObject({ amountPaise: placed.order.summary.totalPaise, method: 'RAZORPAY', providerRefundId: expect.stringMatching(/^rfnd_/) });
    expect(rzp.calls.createRefund).toBe(1);
    // stock was released once by the expiry and is not touched again
    expect(await stockOf(t.prisma, shop.variant.id)).toBe(5);
    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: placed.order.id } })).paymentStatus).toBe('REFUNDED');

    // refund.processed webhook completes the refund
    const rfnd = rzp.refunds.get(refunds[0]!.providerRefundId!)!;
    rfnd.status = 'processed';
    const wr = await sendWebhook(t, 'refund.processed', { refund: { entity: rfnd } }).expect(200);
    expect(wr.body.status).toBe('PROCESSED');
    expect(await t.prisma.refund.findUniqueOrThrow({ where: { id: refunds[0]!.id } })).toMatchObject({ status: 'PROCESSED', processedAt: expect.any(Date) });
    const detail = (await c.client.get(`/api/v1/orders/${placed.order.id}`).expect(200)).body;
    expect(detail.refunds).toEqual([expect.objectContaining({ id: refunds[0]!.id, status: 'PROCESSED', amountPaise: placed.order.summary.totalPaise })]);
  });
});
