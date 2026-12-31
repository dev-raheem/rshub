import type { OrderDetail, OrderSummary, Paginated } from '@rshub/shared';
import { DomainEvents } from '../src/common/events/domain-events.js';
import { CheckoutModule } from '../src/modules/checkout/checkout.module.js';
import { OrdersModule } from '../src/modules/orders/orders.module.js';
import { PaymentsModule } from '../src/modules/payments/payments.module.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createCoupon } from './helpers/cart-fixtures.js';
import {
  createCustomer,
  createShop,
  deliverOrder,
  FakeRazorpay,
  fillCart,
  placeCodOrder,
  placeOrder,
  placePaidOrder,
  sendWebhook,
  staffClient,
  stockOf,
} from './helpers/orders-fixtures.js';

describe('Orders: customer views, cancellation and refunds (e2e)', () => {
  let t: TestApp;
  const rzp = new FakeRazorpay();

  beforeAll(async () => {
    t = await createTestApp({ features: [CheckoutModule, OrdersModule, PaymentsModule] });
    await t.reset();
    rzp.install(t.app);
  });
  afterAll(async () => t.close());
  beforeEach(() => rzp.reset());

  it('GET /orders lists only my orders (paginated, status filter); GET /orders/:id has the exact OrderDetail shape', async () => {
    const a = await createShop(t.prisma, { pricePaise: 30_000, mrpPaise: 40_000, stock: 10 });
    const b = await createShop(t.prisma, { pricePaise: 10_000, mrpPaise: 10_000, stock: 10 });
    const c = await createCustomer(t.app, t.prisma);
    const order = await placeCodOrder(c, t.prisma, [{ variantId: a.variant.id, quantity: 2 }, { variantId: b.variant.id, quantity: 1 }]);
    await placeCodOrder(c, t.prisma, [{ variantId: b.variant.id, quantity: 1 }]);
    const other = await createCustomer(t.app, t.prisma);
    await placeCodOrder(other, t.prisma, [{ variantId: b.variant.id, quantity: 1 }]);

    const list = (await c.client.get('/api/v1/orders?page=1&pageSize=1').expect(200)).body as Paginated<OrderSummary>;
    expect(list.total).toBe(2);
    expect(list.items).toHaveLength(1);
    const all = (await c.client.get('/api/v1/orders').expect(200)).body as Paginated<OrderSummary>;
    const summary = all.items.find((o) => o.id === order.id)!;
    expect(Object.keys(summary).sort()).toEqual(
      ['id', 'orderNumber', 'status', 'paymentMethod', 'paymentStatus', 'totalPaise', 'itemCount', 'lineCount', 'previewItems', 'placedAt', 'deliveredAt'].sort(),
    );
    expect(summary).toMatchObject({ status: 'CONFIRMED', paymentMethod: 'COD', totalPaise: order.summary.totalPaise, itemCount: 3, deliveredAt: null });
    expect((await c.client.get('/api/v1/orders?status=DELIVERED').expect(200)).body.total).toBe(0);
    await c.client.get('/api/v1/orders?status=NOPE').expect(400);

    await other.client.get(`/api/v1/orders/${order.id}`).expect(404);
    await other.client.post(`/api/v1/orders/${order.id}/cancel`, { reason: 'not mine' }).expect(404);

    const d = (await c.client.get(`/api/v1/orders/${order.id}`).expect(200)).body as OrderDetail;
    expect(Object.keys(d).sort()).toEqual(
      ['id', 'orderNumber', 'status', 'paymentMethod', 'paymentStatus', 'placedAt', 'expiresAt', 'shippingAddress', 'items', 'shipments', 'refunds', 'summary', 'canCancel', 'cancelReason'].sort(),
    );
    expect(Object.keys(d.items[0]!).sort()).toEqual(
      [
        'id', 'productId', 'slug', 'title', 'variantTitle', 'imageUrl', 'sku', 'sellerName', 'quantity', 'unitPricePaise', 'unitMrpPaise',
        'lineTotalPaise', 'couponDiscountPaise', 'status', 'canCancel', 'canReturn', 'returnWindowEndsAt', 'canReview', 'returnRequest',
      ].sort(),
    );
    expect(Object.keys(d.shipments[0]!).sort()).toEqual(
      ['id', 'sellerName', 'status', 'courierName', 'awbCode', 'trackingUrl', 'expectedDeliveryAt', 'shippedAt', 'deliveredAt', 'itemIds', 'events', 'invoiceAvailable'].sort(),
    );
    expect(Object.keys(d.summary).sort()).toEqual(
      ['itemsMrpPaise', 'itemsTotalPaise', 'productDiscountPaise', 'couponDiscountPaise', 'couponCode', 'shippingPaise', 'codFeePaise', 'taxIncludedPaise', 'totalPaise'].sort(),
    );
    expect(d.summary).toMatchObject({ itemsMrpPaise: 90_000, itemsTotalPaise: 70_000, productDiscountPaise: 20_000 });
    const lineA = d.items.find((i) => i.productId === a.product.id)!;
    expect(lineA).toMatchObject({ quantity: 2, unitPricePaise: 30_000, unitMrpPaise: 40_000, lineTotalPaise: 60_000, canCancel: true, canReturn: false, canReview: false, returnRequest: null });
    expect(d.shipments.flatMap((s) => s.itemIds).sort()).toEqual(d.items.map((i) => i.id).sort());

    // after delivery: return + review possible, no cancel; tracking events newest-last; invoice flag
    await deliverOrder(t, order.id);
    const shipmentA = await t.prisma.shipment.findFirstOrThrow({ where: { orderId: order.id, sellerId: a.seller.id } });
    await t.prisma.invoice.create({
      data: {
        invoiceNumber: `INV-${order.orderNumber}`, shipmentId: shipmentA.id, orderId: order.id, sellerId: a.seller.id, financialYear: '2026-27', sequence: 1,
        placeOfSupply: 'MH', buyerName: 'Asha Verma', taxablePaise: 50_000, cgstPaise: 5_000, sgstPaise: 5_000, igstPaise: 0, totalPaise: 60_000,
      },
    });
    await t.prisma.review.create({ data: { productId: b.product.id, userId: c.user.id, rating: 5 } });
    const delivered = (await c.client.get(`/api/v1/orders/${order.id}`).expect(200)).body as OrderDetail;
    expect(delivered).toMatchObject({ status: 'DELIVERED', canCancel: false });
    const dA = delivered.items.find((i) => i.productId === a.product.id)!;
    const dB = delivered.items.find((i) => i.productId === b.product.id)!;
    expect(dA).toMatchObject({ status: 'DELIVERED', canCancel: false, canReturn: true, canReview: true });
    expect(Date.parse(dA.returnWindowEndsAt!) - Date.now()).toBeGreaterThan(6 * 86_400_000);
    expect(dB.canReview).toBe(false); // already reviewed
    const sA = delivered.shipments.find((s) => s.id === shipmentA.id)!;
    expect(sA.invoiceAvailable).toBe(true);
    expect(delivered.shipments.find((s) => s.id !== shipmentA.id)!.invoiceAvailable).toBe(false);
    const times = sA.events.map((e) => Date.parse(e.occurredAt));
    expect(times).toEqual([...times].sort((x, y) => x - y));
    expect(sA.events.at(-1)!.status).toBe('DELIVERED');
    await c.client.post(`/api/v1/orders/${order.id}/cancel`, { reason: 'Too late' }).expect(409);
  });

  it('cancelling a COD order: partial then full, stock released, coupon returned once nothing is left', async () => {
    const a = await createShop(t.prisma, { pricePaise: 50_000, stock: 5 });
    const b = await createShop(t.prisma, { pricePaise: 20_000, stock: 5 });
    const coupon = await createCoupon(t.prisma, { type: 'FLAT', value: 5_000, usageLimit: 5 });
    const c = await createCustomer(t.app, t.prisma);
    const order = await placeCodOrder(c, t.prisma, [{ variantId: a.variant.id, quantity: 2 }, { variantId: b.variant.id, quantity: 1 }], coupon.code);
    expect(await stockOf(t.prisma, a.variant.id)).toBe(3);
    const soldOf = async (productId: string) => (await t.prisma.product.findUniqueOrThrow({ where: { id: productId } })).soldCount;
    expect(await soldOf(a.product.id)).toBe(2); // COD is confirmed (and counted) at checkout
    expect(await soldOf(b.product.id)).toBe(1);
    const itemA = order.items.find((i) => i.productId === a.product.id)!;
    const itemB = order.items.find((i) => i.productId === b.product.id)!;

    await c.client.post(`/api/v1/orders/${order.id}/cancel`, { reason: 'x' }).expect(400); // reason too short
    await c.client.post(`/api/v1/orders/${order.id}/cancel`, { reason: 'Changed my mind', itemIds: ['cxxxxxxxxxxxxxxxxxxxxxxxx'] }).expect(404);

    const partial = (await c.client.post(`/api/v1/orders/${order.id}/cancel`, { reason: 'Changed my mind', itemIds: [itemA.id] }).expect(200)).body as OrderDetail;
    expect(partial.items.find((i) => i.id === itemA.id)).toMatchObject({ status: 'CANCELLED', canCancel: false });
    expect(partial.items.find((i) => i.id === itemB.id)).toMatchObject({ status: 'CONFIRMED', canCancel: true });
    expect(partial).toMatchObject({ status: 'CONFIRMED', canCancel: true });
    expect(await stockOf(t.prisma, a.variant.id)).toBe(5);
    expect(await soldOf(a.product.id)).toBe(0); // the cancelled units no longer count as sold
    expect(await soldOf(b.product.id)).toBe(1);
    expect((await t.prisma.coupon.findUniqueOrThrow({ where: { id: coupon.id } })).usedCount).toBe(1);

    const again = await c.client.post(`/api/v1/orders/${order.id}/cancel`, { reason: 'Changed my mind', itemIds: [itemA.id] }).expect(409);
    expect(again.body.code).toBe('NOT_CANCELLABLE');

    const full = (await c.client.post(`/api/v1/orders/${order.id}/cancel`, { reason: 'Ordered by mistake' }).expect(200)).body as OrderDetail;
    expect(full).toMatchObject({ status: 'CANCELLED', canCancel: false, refunds: [], paymentStatus: 'FAILED' });
    expect(await stockOf(t.prisma, b.variant.id)).toBe(5);
    expect(await soldOf(b.product.id)).toBe(0);
    expect((await t.prisma.coupon.findUniqueOrThrow({ where: { id: coupon.id } })).usedCount).toBe(0);
    expect(await t.prisma.couponRedemption.count({ where: { orderId: order.id } })).toBe(0);
    expect(await t.prisma.payment.findFirstOrThrow({ where: { orderId: order.id } })).toMatchObject({ status: 'FAILED' });
    expect(await t.prisma.refund.count({ where: { orderId: order.id } })).toBe(0);
    await c.client.post(`/api/v1/orders/${order.id}/cancel`, { reason: 'Ordered by mistake' }).expect(409);
  });

  it('an unpaid online order can only be cancelled in full; nothing is refunded', async () => {
    const shop = await createShop(t.prisma, { pricePaise: 20_000, stock: 5 });
    const shop2 = await createShop(t.prisma, { pricePaise: 20_000, stock: 5 });
    const c = await createCustomer(t.app, t.prisma);
    await fillCart(t.prisma, c.user.id, [{ variantId: shop.variant.id, quantity: 1 }, { variantId: shop2.variant.id, quantity: 1 }]);
    const placed = (await placeOrder(c.client, { addressId: c.address.id, paymentMethod: 'RAZORPAY' }).expect(201)).body;
    const part = await c.client.post(`/api/v1/orders/${placed.order.id}/cancel`, { reason: 'Changed my mind', itemIds: [placed.order.items[0].id] }).expect(422);
    expect(part.body.code).toBe('NOT_CANCELLABLE');
    const res = (await c.client.post(`/api/v1/orders/${placed.order.id}/cancel`, { reason: 'Changed my mind' }).expect(200)).body as OrderDetail;
    expect(res).toMatchObject({ status: 'CANCELLED', paymentStatus: 'FAILED', refunds: [] });
    expect(await stockOf(t.prisma, shop.variant.id)).toBe(5);
    // never confirmed, so never counted: cancelling must not push soldCount below its real value
    expect((await t.prisma.product.findUniqueOrThrow({ where: { id: shop.product.id } })).soldCount).toBe(0);
    expect(rzp.calls.createRefund).toBe(0);
    await c.client.post(`/api/v1/orders/${placed.order.id}/pay`).expect(409);
  });

  it('cancelling a prepaid order refunds each cancelled item once; repeated events never double-refund', async () => {
    const a = await createShop(t.prisma, { pricePaise: 30_000, stock: 5 });
    const b = await createShop(t.prisma, { pricePaise: 10_000, stock: 5 });
    const c = await createCustomer(t.app, t.prisma);
    const { order } = await placePaidOrder(rzp, c, t.prisma, [{ variantId: a.variant.id, quantity: 1 }, { variantId: b.variant.id, quantity: 1 }]);
    expect(order).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'CAPTURED' });
    const total = order.summary.totalPaise;
    const itemA = order.items.find((i) => i.productId === a.product.id)!;
    const dbItemA = await t.prisma.orderItem.findUniqueOrThrow({ where: { id: itemA.id } });

    const partial = (await c.client.post(`/api/v1/orders/${order.id}/cancel`, { reason: 'Found it cheaper', itemIds: [itemA.id] }).expect(200)).body as OrderDetail;
    expect(partial.paymentStatus).toBe('PARTIALLY_REFUNDED');
    expect(partial.refunds).toEqual([expect.objectContaining({ amountPaise: dbItemA.netPaise, status: 'PENDING' })]);
    expect(rzp.calls.createRefund).toBe(1);

    // the same event delivered again (and concurrently) changes nothing
    const events = t.app.get(DomainEvents);
    await Promise.all(
      Array.from({ length: 4 }, () => events.emit('order.items_cancelled', { orderId: order.id, itemIds: [itemA.id], reason: 'replay', actor: 'SYSTEM' })),
    );
    expect(await t.prisma.refund.count({ where: { orderId: order.id } })).toBe(1);
    expect(rzp.calls.createRefund).toBe(1);

    // the cancelled item was already refunded automatically: an item-scoped admin refund can't pay it out again
    const finance = await staffClient(t.app, t.prisma, ['FINANCE']);
    const again = await finance.client.post(`/api/v1/admin/orders/${order.id}/refund`, { amountPaise: 1_000, reason: 'Goodwill', orderItemId: itemA.id }).expect(422);
    expect(again.body).toMatchObject({ code: 'REFUND_LIMIT_EXCEEDED', details: { maxRefundablePaise: 0 } });
    expect(await t.prisma.refund.count({ where: { orderId: order.id } })).toBe(1);

    // cancelling the rest refunds the remainder including shipping — in total exactly what was captured
    const full = (await c.client.post(`/api/v1/orders/${order.id}/cancel`, { reason: 'Found it cheaper' }).expect(200)).body as OrderDetail;
    expect(full).toMatchObject({ status: 'CANCELLED', paymentStatus: 'REFUNDED' });
    const refunds = await t.prisma.refund.findMany({ where: { orderId: order.id } });
    expect(refunds).toHaveLength(2);
    expect(refunds.reduce((s, r) => s + r.amountPaise, 0)).toBe(total);
    expect(refunds.every((r) => r.method === 'RAZORPAY' && r.providerRefundId)).toBe(true);
    await events.emit('order.items_cancelled', { orderId: order.id, itemIds: [], reason: 'replay', actor: 'ADMIN' });
    expect(await t.prisma.refund.count({ where: { orderId: order.id } })).toBe(2);
    expect(await stockOf(t.prisma, a.variant.id)).toBe(5);

    // refund.processed webhooks mark them processed; payment stays REFUNDED
    for (const r of refunds) {
      const ent = { ...rzp.refunds.get(r.providerRefundId!)!, status: 'processed' as const };
      await sendWebhook(t, 'refund.processed', { refund: { entity: ent } }).expect(200);
    }
    const after = (await c.client.get(`/api/v1/orders/${order.id}`).expect(200)).body as OrderDetail;
    expect(after.refunds.every((r) => r.status === 'PROCESSED' && r.processedAt)).toBe(true);
    expect(after.paymentStatus).toBe('REFUNDED');
  });

  it('admin refunds: permission, limits, failures + retry, listing and audit', async () => {
    const shop = await createShop(t.prisma, { pricePaise: 40_000, stock: 5 });
    const c = await createCustomer(t.app, t.prisma);
    const { order } = await placePaidOrder(rzp, c, t.prisma, [{ variantId: shop.variant.id, quantity: 1 }]);
    const total = order.summary.totalPaise;
    const admin = await staffClient(t.app, t.prisma, ['FINANCE']);

    await c.client.get('/api/v1/admin/refunds').expect(403);
    await c.client.post(`/api/v1/admin/orders/${order.id}/refund`, { amountPaise: 1000, reason: 'goodwill' }).expect(403);

    const tooMuch = await admin.client.post(`/api/v1/admin/orders/${order.id}/refund`, { amountPaise: total + 1, reason: 'Goodwill' }).expect(422);
    expect(tooMuch.body).toMatchObject({ code: 'REFUND_LIMIT_EXCEEDED', details: { maxRefundablePaise: total } });
    await admin.client.post(`/api/v1/admin/orders/${order.id}/refund`, { amountPaise: 50, reason: 'Goodwill' }).expect(400);

    // Razorpay rejects the first attempt → FAILED; finance retries
    rzp.failCreateRefund = 1;
    const failed = (await admin.client.post(`/api/v1/admin/orders/${order.id}/refund`, { amountPaise: 5_000, reason: 'Late delivery goodwill' }).expect(201)).body;
    expect(failed).toMatchObject({ orderId: order.id, orderNumber: order.orderNumber, amountPaise: 5_000, method: 'RAZORPAY', status: 'FAILED', failureReason: 'Simulated refund failure' });
    const markRp = await admin.client.post(`/api/v1/admin/refunds/${failed.id}/mark-processed`, { reference: 'UTR123' }).expect(409);
    expect(markRp.body.code).toBe('REFUND_NOT_ALLOWED');
    const retried = (await admin.client.post(`/api/v1/admin/refunds/${failed.id}/retry`).expect(200)).body;
    expect(retried).toMatchObject({ status: 'PENDING', providerRefundId: expect.stringMatching(/^rfnd_/), failureReason: null });
    await admin.client.post(`/api/v1/admin/refunds/${failed.id}/retry`).expect(409);

    // concurrent admin refunds can't exceed the captured amount
    const remaining = total - 5_000;
    const race = await Promise.all(
      [1, 2, 3].map(() => admin.client.post(`/api/v1/admin/orders/${order.id}/refund`, { amountPaise: remaining, reason: 'Full refund' })),
    );
    expect(race.filter((r) => r.status === 201)).toHaveLength(1);
    expect(race.filter((r) => r.status === 422).every((r) => r.body.code === 'REFUND_LIMIT_EXCEEDED')).toBe(true);
    const refunds = await t.prisma.refund.findMany({ where: { orderId: order.id, status: { not: 'FAILED' } } });
    expect(refunds.reduce((s, r) => s + r.amountPaise, 0)).toBe(total);
    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus).toBe('REFUNDED');

    const list = (await admin.client.get(`/api/v1/admin/refunds?orderNumber=${order.orderNumber.toLowerCase()}`).expect(200)).body;
    expect(list.total).toBe(2);
    expect(list.items[0]).toMatchObject({ customer: { id: c.user.id }, initiatedById: admin.user.id });
    expect((await admin.client.get('/api/v1/admin/refunds?status=FAILED').expect(200)).body.items.every((r: { status: string }) => r.status === 'FAILED')).toBe(true);
    await admin.client.get(`/api/v1/admin/refunds/${failed.id}`).expect(200);

    const audits = await t.prisma.auditLog.findMany({ where: { actorId: admin.user.id, entityType: 'Refund' } });
    expect(audits.map((a) => a.action).sort()).toEqual(['refund.create', 'refund.create', 'refund.retry']);

    // COD order with nothing collected can't be refunded
    const cod = await placeCodOrder(c, t.prisma, [{ variantId: shop.variant.id, quantity: 1 }]);
    const none = await admin.client.post(`/api/v1/admin/orders/${cod.id}/refund`, { amountPaise: 1_000, reason: 'Goodwill' }).expect(409);
    expect(none.body.code).toBe('REFUND_NOT_ALLOWED');
  });
});
