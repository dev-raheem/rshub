import type { CheckoutQuote, PlaceOrderResponse } from '@rshub/shared';
import { CheckoutModule } from '../src/modules/checkout/checkout.module.js';
import { isValidOrderNumber } from '../src/modules/checkout/order-number.js';
import { OrdersModule } from '../src/modules/orders/orders.module.js';
import { PaymentsModule } from '../src/modules/payments/payments.module.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createCoupon } from './helpers/cart-fixtures.js';
import { createCustomer, createShop, FakeRazorpay, fillCart, placeOrder, stockOf } from './helpers/orders-fixtures.js';

describe('Checkout: quote & order placement (e2e)', () => {
  let t: TestApp;
  const rzp = new FakeRazorpay();

  beforeAll(async () => {
    t = await createTestApp({ features: [CheckoutModule, OrdersModule, PaymentsModule] });
    await t.reset();
    rzp.install(t.app);
  });
  afterAll(async () => t.close());
  beforeEach(() => rzp.reset());

  it('quotes the cart for the delivery state with COD/Razorpay availability and coupon feedback', async () => {
    const shop = await createShop(t.prisma, { pricePaise: 30_000, mrpPaise: 40_000, state: 'MH' });
    const c = await createCustomer(t.app, t.prisma, 'KA');
    const coupon = await createCoupon(t.prisma, { type: 'FLAT', value: 5_000 });

    const empty = await c.client.post('/api/v1/checkout/quote', {}).expect(400);
    expect(empty.body.code).toBe('CART_EMPTY');

    await fillCart(t.prisma, c.user.id, [{ variantId: shop.variant.id, quantity: 1 }]);
    const res = await c.client.post('/api/v1/checkout/quote', { paymentMethod: 'COD', couponCode: coupon.code }).expect(200);
    const q = res.body as CheckoutQuote;
    expect(q.summary).toMatchObject({ itemsTotalPaise: 30_000, couponDiscountPaise: 5_000, shippingPaise: 4_000, totalPaise: 29_000 });
    expect(q.coupon).toMatchObject({ code: coupon.code, applied: true, discountPaise: 5_000 });
    expect(q).toMatchObject({ codAllowed: true, codUnavailableReason: null, razorpayEnabled: true, warnings: [] });
    expect(q.deliveryEstimate).toMatch(/^Delivery by /);

    const bad = await c.client.post('/api/v1/checkout/quote', { couponCode: 'NOPE1234' }).expect(200);
    expect(bad.body.coupon).toMatchObject({ applied: false, message: 'Invalid coupon code' });

    // admin switched online payments off
    await t.prisma.setting.create({ data: { key: 'payment.razorpayEnabled', value: false } });
    await t.redis.del('settings:all');
    const off = await c.client.post('/api/v1/checkout/quote', {}).expect(200);
    expect(off.body.razorpayEnabled).toBe(false);
    await t.prisma.setting.delete({ where: { key: 'payment.razorpayEnabled' } });
    await t.redis.del('settings:all');

    // someone else's address is not found
    const other = await createCustomer(t.app, t.prisma);
    await c.client.post('/api/v1/checkout/quote', { addressId: other.address.id }).expect(404);
  });

  it('COD happy path: confirmed at once, stock reserved, commissions snapshotted, cart cleared, one package per seller', async () => {
    const a = await createShop(t.prisma, { pricePaise: 60_000, mrpPaise: 80_000, state: 'MH', gstRateBps: 1800, stock: 5 });
    const b = await createShop(t.prisma, { pricePaise: 20_000, mrpPaise: 20_000, state: 'DL', gstRateBps: 1800, stock: 5 });
    const c = await createCustomer(t.app, t.prisma, 'MH');
    await fillCart(t.prisma, c.user.id, [
      { variantId: a.variant.id, quantity: 2 },
      { variantId: b.variant.id, quantity: 1 },
    ]);
    const quote = (await c.client.post('/api/v1/checkout/quote', { addressId: c.address.id, paymentMethod: 'COD' }).expect(200)).body as CheckoutQuote;

    const res = await placeOrder(c.client, { addressId: c.address.id, paymentMethod: 'COD', expectedTotalPaise: quote.summary.totalPaise, notes: 'Ring the bell' }).expect(201);
    const body = res.body as PlaceOrderResponse;
    expect(body.payment).toBeNull();
    const order = body.order;
    expect(isValidOrderNumber(order.orderNumber)).toBe(true);
    expect(order).toMatchObject({ status: 'CONFIRMED', paymentMethod: 'COD', paymentStatus: 'PENDING', expiresAt: null, canCancel: true, cancelReason: null });
    expect(order.summary).toMatchObject({ itemsTotalPaise: 140_000, shippingPaise: 0, totalPaise: quote.summary.totalPaise });
    expect(order.shippingAddress).toMatchObject({ name: 'Asha Verma', state: 'MH', pincode: '411001' });
    expect(order.items).toHaveLength(2);
    expect(order.items.every((i) => i.status === 'CONFIRMED' && i.canCancel && !i.canReturn)).toBe(true);
    expect(order.shipments).toHaveLength(2);
    expect(order.shipments.every((s) => s.status === 'CONFIRMED' && s.events.at(-1)?.status === 'CONFIRMED' && !s.invoiceAvailable)).toBe(true);

    expect(await stockOf(t.prisma, a.variant.id)).toBe(3);
    expect(await stockOf(t.prisma, b.variant.id)).toBe(4);
    expect(await t.prisma.cartItem.count({ where: { cart: { userId: c.user.id } } })).toBe(0);
    expect(await t.prisma.commission.count({ where: { orderItem: { orderId: order.id } } })).toBe(2);
    const payment = await t.prisma.payment.findFirstOrThrow({ where: { orderId: order.id } });
    expect(payment).toMatchObject({ provider: 'COD', status: 'PENDING', amountPaise: order.summary.totalPaise });

    // GST snapshot: MH seller → MH buyer is intra-state (CGST+SGST), DL seller → IGST
    const items = await t.prisma.orderItem.findMany({ where: { orderId: order.id } });
    const intra = items.find((i) => i.sellerId === a.seller.id)!;
    const inter = items.find((i) => i.sellerId === b.seller.id)!;
    expect(intra).toMatchObject({ netPaise: 120_000, igstPaise: 0, hsnCode: expect.any(String), isReturnable: true, returnWindowDays: 7 });
    expect(intra.cgstPaise + intra.sgstPaise + intra.taxablePaise).toBe(120_000);
    expect(inter).toMatchObject({ cgstPaise: 0, sgstPaise: 0 });
    expect(inter.igstPaise + inter.taxablePaise).toBe(20_000);
    const dbOrder = await t.prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(dbOrder).toMatchObject({ notes: 'Ring the bell', deliveryState: 'MH', confirmedAt: expect.any(Date) });
    // the seller is told about the new order
    const sellerNote = await t.prisma.notification.findFirst({ where: { userId: a.sellerUser.id, title: 'New order received' } });
    expect(sellerNote).not.toBeNull();
  });

  it('requires an Idempotency-Key and returns the same order for a retried request', async () => {
    const shop = await createShop(t.prisma, { stock: 5 });
    const c = await createCustomer(t.app, t.prisma);
    await fillCart(t.prisma, c.user.id, [{ variantId: shop.variant.id, quantity: 1 }]);

    const missing = await placeOrder(c.client, { addressId: c.address.id, paymentMethod: 'COD' }, null).expect(400);
    expect(missing.body.code).toBe('IDEMPOTENCY_KEY_INVALID');
    await placeOrder(c.client, { addressId: c.address.id, paymentMethod: 'COD' }, 'short').expect(400);

    const first = await placeOrder(c.client, { addressId: c.address.id, paymentMethod: 'COD' }, 'retry-key-0001').expect(201);
    // the cart is empty now, but the retry must still return the original order
    const retry = await placeOrder(c.client, { addressId: c.address.id, paymentMethod: 'COD' }, 'retry-key-0001').expect(200);
    expect(retry.headers['idempotent-replayed']).toBe('true');
    expect(retry.body.order.id).toBe(first.body.order.id);
    expect(retry.body.order.orderNumber).toBe(first.body.order.orderNumber);
    expect(await t.prisma.order.count({ where: { userId: c.user.id } })).toBe(1);
    expect(await stockOf(t.prisma, shop.variant.id)).toBe(4);

    // a new key with an empty cart
    const empty = await placeOrder(c.client, { addressId: c.address.id, paymentMethod: 'COD' }, 'retry-key-0002').expect(400);
    expect(empty.body.code).toBe('CART_EMPTY');
  });

  it('concurrent requests with the same Idempotency-Key create exactly one order', async () => {
    const shop = await createShop(t.prisma, { stock: 10 });
    const c = await createCustomer(t.app, t.prisma);
    await fillCart(t.prisma, c.user.id, [{ variantId: shop.variant.id, quantity: 2 }]);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => placeOrder(c.client, { addressId: c.address.id, paymentMethod: 'COD' }, 'same-key-concurrent')),
    );
    expect(results.every((r) => r.status === 200 || r.status === 201)).toBe(true);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(new Set(results.map((r) => r.body.order.id)).size).toBe(1);
    expect(await t.prisma.order.count({ where: { userId: c.user.id } })).toBe(1);
    expect(await stockOf(t.prisma, shop.variant.id)).toBe(8);
  });

  it('a double submit with different Idempotency-Keys cannot turn one cart into two orders', async () => {
    const shop = await createShop(t.prisma, { stock: 10 });
    const c = await createCustomer(t.app, t.prisma);
    await fillCart(t.prisma, c.user.id, [{ variantId: shop.variant.id, quantity: 2 }]);
    const results = await Promise.all(
      [1, 2, 3, 4].map((n) => placeOrder(c.client, { addressId: c.address.id, paymentMethod: 'COD' }, `double-submit-${n}`)),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status !== 201).every((r) => r.status === 409 || (r.status === 400 && r.body.code === 'CART_EMPTY'))).toBe(true);
    expect(await t.prisma.order.count({ where: { userId: c.user.id } })).toBe(1);
    expect(await stockOf(t.prisma, shop.variant.id)).toBe(8);
  });

  it('two customers racing for the last unit: exactly one order, stock never negative', async () => {
    const shop = await createShop(t.prisma, { stock: 1 });
    const customers = await Promise.all(Array.from({ length: 4 }, () => createCustomer(t.app, t.prisma)));
    for (const c of customers) await fillCart(t.prisma, c.user.id, [{ variantId: shop.variant.id, quantity: 1 }]);
    const results = await Promise.all(customers.map((c) => placeOrder(c.client, { addressId: c.address.id, paymentMethod: 'COD' })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    const losers = results.filter((r) => r.status !== 201);
    expect(losers.every((r) => r.status === 409 && r.body.code === 'OUT_OF_STOCK')).toBe(true);
    expect(losers[0]!.body.details.lines[0]).toMatchObject({ variantId: shop.variant.id, requestedQty: 1, availableQty: 0 });
    expect(await stockOf(t.prisma, shop.variant.id)).toBe(0);
    expect(await t.prisma.order.count({ where: { items: { some: { variantId: shop.variant.id } } } })).toBe(1);
    // the losers keep their carts
    expect(await t.prisma.cartItem.count({ where: { variantId: shop.variant.id } })).toBe(3);
  });

  it('rejects changed prices, short stock, unavailable COD and invalid coupons without side effects', async () => {
    const shop = await createShop(t.prisma, { pricePaise: 50_000, mrpPaise: 50_000, stock: 2 });
    const noCod = await createShop(t.prisma, { pricePaise: 10_000, stock: 5, isCodAvailable: false });
    const c = await createCustomer(t.app, t.prisma);

    await fillCart(t.prisma, c.user.id, [{ variantId: shop.variant.id, quantity: 1 }]);
    const changed = await placeOrder(c.client, { addressId: c.address.id, paymentMethod: 'COD', expectedTotalPaise: 49_000 }).expect(409);
    expect(changed.body.code).toBe('PRICE_CHANGED');
    expect(changed.body.details).toMatchObject({ expectedTotalPaise: 49_000, totalPaise: 50_000, summary: { totalPaise: 50_000 } });

    await fillCart(t.prisma, c.user.id, [{ variantId: shop.variant.id, quantity: 3 }]);
    const short = await placeOrder(c.client, { addressId: c.address.id, paymentMethod: 'COD' }).expect(409);
    expect(short.body.code).toBe('OUT_OF_STOCK');
    expect(short.body.details.lines).toEqual([{ variantId: shop.variant.id, title: shop.product.title, requestedQty: 3, availableQty: 2 }]);

    await fillCart(t.prisma, c.user.id, [{ variantId: shop.variant.id, quantity: 1 }, { variantId: noCod.variant.id, quantity: 1 }]);
    const cod = await placeOrder(c.client, { addressId: c.address.id, paymentMethod: 'COD' }).expect(422);
    expect(cod.body.code).toBe('COD_UNAVAILABLE');

    const coupon = await placeOrder(c.client, { addressId: c.address.id, paymentMethod: 'RAZORPAY', couponCode: 'NOSUCHCODE' }).expect(422);
    expect(coupon.body.code).toBe('COUPON_INVALID');
    const expired = await createCoupon(t.prisma, { endsAt: new Date(Date.now() - 60_000) });
    const exp = await placeOrder(c.client, { addressId: c.address.id, paymentMethod: 'RAZORPAY', couponCode: expired.code }).expect(422);
    expect(exp.body).toMatchObject({ code: 'COUPON_INVALID', details: { reason: 'EXPIRED' } });

    const other = await createCustomer(t.app, t.prisma);
    await placeOrder(c.client, { addressId: other.address.id, paymentMethod: 'COD' }).expect(404);

    expect(await t.prisma.order.count({ where: { userId: c.user.id } })).toBe(0);
    expect(await stockOf(t.prisma, shop.variant.id)).toBe(2);
  });

  it('coupon usage limit holds under concurrency (conditional usedCount increment)', async () => {
    const shop = await createShop(t.prisma, { pricePaise: 50_000, stock: 20 });
    const coupon = await createCoupon(t.prisma, { type: 'FLAT', value: 10_000, usageLimit: 2, usagePerUser: 1 });
    const customers = await Promise.all(Array.from({ length: 5 }, () => createCustomer(t.app, t.prisma)));
    for (const c of customers) await fillCart(t.prisma, c.user.id, [{ variantId: shop.variant.id, quantity: 1 }], coupon.code);
    const results = await Promise.all(customers.map((c) => placeOrder(c.client, { addressId: c.address.id, paymentMethod: 'COD' })));
    const ok = results.filter((r) => r.status === 201);
    expect(ok).toHaveLength(2);
    expect(ok.every((r) => r.body.order.summary.couponDiscountPaise === 10_000 && r.body.order.summary.couponCode === coupon.code)).toBe(true);
    expect(results.filter((r) => r.status === 422).every((r) => r.body.code === 'COUPON_INVALID')).toBe(true);
    const fresh = await t.prisma.coupon.findUniqueOrThrow({ where: { id: coupon.id } });
    expect(fresh.usedCount).toBe(2);
    expect(await t.prisma.couponRedemption.count({ where: { couponId: coupon.id } })).toBe(2);
    expect(await stockOf(t.prisma, shop.variant.id)).toBe(18);
  });

  it('per-user coupon limit holds when the same user checks out twice at once', async () => {
    const shop = await createShop(t.prisma, { pricePaise: 50_000, stock: 20 });
    const coupon = await createCoupon(t.prisma, { type: 'FLAT', value: 5_000, usagePerUser: 1 });
    const c = await createCustomer(t.app, t.prisma);
    await fillCart(t.prisma, c.user.id, [{ variantId: shop.variant.id, quantity: 1 }], coupon.code);
    const results = await Promise.all([1, 2, 3].map((n) => placeOrder(c.client, { addressId: c.address.id, paymentMethod: 'COD' }, `per-user-${n}-key`)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await t.prisma.couponRedemption.count({ where: { couponId: coupon.id, userId: c.user.id } })).toBe(1);
  });

  it('RAZORPAY: order awaits payment with a Razorpay order; gateway failure is recoverable via /orders/:id/pay', async () => {
    const shop = await createShop(t.prisma, { pricePaise: 70_000, stock: 3 });
    const c = await createCustomer(t.app, t.prisma);
    await fillCart(t.prisma, c.user.id, [{ variantId: shop.variant.id, quantity: 1 }]);
    const res = await placeOrder(c.client, { addressId: c.address.id, paymentMethod: 'RAZORPAY' }).expect(201);
    const body = res.body as PlaceOrderResponse;
    expect(body.order).toMatchObject({ status: 'PENDING_PAYMENT', paymentMethod: 'RAZORPAY', paymentStatus: 'PENDING', canCancel: true });
    expect(Date.parse(body.order.expiresAt!) - Date.now()).toBeGreaterThan(29 * 60_000);
    expect(body.payment).toMatchObject({
      provider: 'RAZORPAY', keyId: 'rzp_test_e2e', amountPaise: body.order.summary.totalPaise, currency: 'INR', name: 'RSHUB',
      description: `Order ${body.order.orderNumber}`, prefill: { name: 'Test User', email: c.user.email, contact: '+919876543210' },
    });
    expect(JSON.stringify(body)).not.toContain('e2e_razorpay_secret');
    const rpOrder = rzp.orders.get(body.payment!.razorpayOrderId)!;
    expect(rpOrder).toMatchObject({ amount: body.order.summary.totalPaise, currency: 'INR', receipt: body.order.orderNumber, notes: { orderId: body.order.id } });
    const payment = await t.prisma.payment.findFirstOrThrow({ where: { orderId: body.order.id } });
    expect(payment).toMatchObject({ provider: 'RAZORPAY', status: 'CREATED', providerOrderId: rpOrder.id });
    expect(await stockOf(t.prisma, shop.variant.id)).toBe(2); // reserved until paid or expired
    expect(await t.prisma.commission.count({ where: { orderItem: { orderId: body.order.id } } })).toBe(0);

    // /pay reuses the same Razorpay order
    const again = await c.client.post(`/api/v1/orders/${body.order.id}/pay`).expect(200);
    expect(again.body.payment.razorpayOrderId).toBe(rpOrder.id);
    expect(rzp.calls.createOrder).toBe(1);

    // Razorpay down while placing: order kept, payment info null, /pay retries
    await fillCart(t.prisma, c.user.id, [{ variantId: shop.variant.id, quantity: 1 }]);
    rzp.failCreateOrder = 1;
    const down = await placeOrder(c.client, { addressId: c.address.id, paymentMethod: 'RAZORPAY' }).expect(201);
    expect(down.body.payment).toBeNull();
    expect(down.body.order.status).toBe('PENDING_PAYMENT');
    const retry = await c.client.post(`/api/v1/orders/${down.body.order.id}/pay`).expect(200);
    expect(retry.body.payment.razorpayOrderId).toMatch(/^order_/);

    // other users can't open payment for it; COD orders aren't payable
    const other = await createCustomer(t.app, t.prisma);
    await other.client.post(`/api/v1/orders/${down.body.order.id}/pay`).expect(404);
  });
});
