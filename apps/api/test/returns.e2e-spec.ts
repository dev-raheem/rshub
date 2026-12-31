import type { OrderDetail, ReturnRequestView } from '@rshub/shared';
import { CheckoutModule } from '../src/modules/checkout/checkout.module.js';
import { OrdersModule } from '../src/modules/orders/orders.module.js';
import { PaymentsModule } from '../src/modules/payments/payments.module.js';
import { ReturnsModule } from '../src/modules/returns/returns.module.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import {
  createCustomer,
  createShop,
  deliverOrder,
  FakeRazorpay,
  placeCodOrder,
  placePaidOrder,
  sellerOwnerClient,
  sendWebhook,
  staffClient,
  stockOf,
} from './helpers/orders-fixtures.js';

describe('Returns: request, seller/admin handling, refunds (e2e)', () => {
  let t: TestApp;
  const rzp = new FakeRazorpay();

  beforeAll(async () => {
    t = await createTestApp({ features: [CheckoutModule, OrdersModule, PaymentsModule, ReturnsModule] });
    await t.reset();
    rzp.install(t.app);
  });
  afterAll(async () => t.close());
  beforeEach(() => rzp.reset());

  it('prepaid: request → seller approve → picked up → received → Razorpay refund → REFUNDED (with eligibility and ownership checks)', async () => {
    const shop = await createShop(t.prisma, { pricePaise: 25_000, stock: 10 });
    const otherShop = await createShop(t.prisma, { pricePaise: 10_000, stock: 10 });
    const c = await createCustomer(t.app, t.prisma);
    const { order } = await placePaidOrder(rzp, c, t.prisma, [{ variantId: shop.variant.id, quantity: 3 }]);
    const item = order.items[0]!;
    const dbItem = await t.prisma.orderItem.findUniqueOrThrow({ where: { id: item.id } });

    // not delivered yet
    const early = await c.client.post('/api/v1/returns', { orderItemId: item.id, reason: 'DAMAGED' }).expect(422);
    expect(early.body.code).toBe('NOT_RETURNABLE');
    await deliverOrder(t, order.id);
    expect(await stockOf(t.prisma, shop.variant.id)).toBe(7);

    // someone else's item
    const stranger = await createCustomer(t.app, t.prisma);
    await stranger.client.post('/api/v1/returns', { orderItemId: item.id, reason: 'DAMAGED' }).expect(404);
    await c.client.post('/api/v1/returns', { orderItemId: item.id, reason: 'NOT_A_REASON' }).expect(400);
    await c.client.post('/api/v1/returns', { orderItemId: item.id, reason: 'DAMAGED', quantity: 4 }).expect(400);

    const created = (await c.client.post('/api/v1/returns', { orderItemId: item.id, reason: 'DAMAGED', comment: 'Box was crushed', quantity: 2 }).expect(201)).body as ReturnRequestView;
    expect(Object.keys(created).sort()).toEqual(
      ['id', 'orderId', 'orderNumber', 'orderItemId', 'productTitle', 'imageUrl', 'quantity', 'reason', 'comment', 'status', 'refundAmountPaise', 'createdAt', 'updatedAt'].sort(),
    );
    expect(created).toMatchObject({ orderId: order.id, orderNumber: order.orderNumber, quantity: 2, status: 'REQUESTED', comment: 'Box was crushed', refundAmountPaise: Math.floor((dbItem.netPaise * 2) / 3) });
    const dup = await c.client.post('/api/v1/returns', { orderItemId: item.id, reason: 'DAMAGED' }).expect(409);
    expect(dup.body.code).toBe('RETURN_EXISTS');

    const detail = (await c.client.get(`/api/v1/orders/${order.id}`).expect(200)).body as OrderDetail;
    expect(detail.items[0]).toMatchObject({ status: 'RETURN_REQUESTED', canReturn: false, returnRequest: { id: created.id, status: 'REQUESTED', reason: 'DAMAGED' } });
    expect((await c.client.get('/api/v1/returns').expect(200)).body).toMatchObject({ total: 1, items: [{ id: created.id }] });
    await stranger.client.get(`/api/v1/returns/${created.id}`).expect(404);
    expect((await stranger.client.get('/api/v1/returns').expect(200)).body.total).toBe(0);

    // seller panel: only the owning seller sees/acts; customers aren't sellers
    const seller = await sellerOwnerClient(t.app, shop.sellerUser);
    const otherSeller = await sellerOwnerClient(t.app, otherShop.sellerUser);
    await c.client.get('/api/v1/seller/returns').expect(403);
    await otherSeller.get(`/api/v1/seller/returns/${created.id}`).expect(404);
    await otherSeller.post(`/api/v1/seller/returns/${created.id}/approve`).expect(404);
    expect((await otherSeller.get('/api/v1/seller/returns').expect(200)).body.total).toBe(0);
    const sList = (await seller.get('/api/v1/seller/returns?status=REQUESTED').expect(200)).body;
    expect(sList.items[0]).toMatchObject({ id: created.id, paymentMethod: 'RAZORPAY', itemStatus: 'RETURN_REQUESTED', customer: { id: c.user.id }, refund: null });

    // out-of-order actions are refused
    const early2 = await seller.post(`/api/v1/seller/returns/${created.id}/receive`).expect(409);
    expect(early2.body.code).toBe('RETURN_INVALID_STATE');
    await seller.post(`/api/v1/seller/returns/${created.id}/picked-up`, {}).expect(409);

    const approved = (await seller.post(`/api/v1/seller/returns/${created.id}/approve`).expect(200)).body;
    expect(approved).toMatchObject({ status: 'APPROVED', itemStatus: 'RETURN_APPROVED', approvedAt: expect.any(String) });
    await c.client.post(`/api/v1/returns/${created.id}/cancel`).expect(409); // can't withdraw after approval
    const picked = (await seller.post(`/api/v1/seller/returns/${created.id}/picked-up`, { awb: 'RTN123456' }).expect(200)).body;
    expect(picked).toMatchObject({ status: 'PICKED_UP', pickupAwb: 'RTN123456' });

    const received = (await seller.post(`/api/v1/seller/returns/${created.id}/receive`).expect(200)).body;
    expect(received).toMatchObject({
      status: 'REFUND_INITIATED', itemStatus: 'REFUND_INITIATED', receivedAt: expect.any(String),
      refund: { amountPaise: created.refundAmountPaise, method: 'RAZORPAY', status: 'PENDING' },
    });
    expect(await stockOf(t.prisma, shop.variant.id)).toBe(9); // 2 units restocked
    // 3 sold on payment capture, 2 came back
    expect((await t.prisma.product.findUniqueOrThrow({ where: { id: shop.product.id } })).soldCount).toBe(1);
    expect(rzp.calls.createRefund).toBe(1);
    // receiving again doesn't refund again
    await seller.post(`/api/v1/seller/returns/${created.id}/receive`).expect(409);
    expect(await t.prisma.refund.count({ where: { returnRequestId: created.id } })).toBe(1);
    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus).toBe('PARTIALLY_REFUNDED');

    // refund.processed webhook completes it
    const refund = await t.prisma.refund.findFirstOrThrow({ where: { returnRequestId: created.id } });
    const ent = { ...rzp.refunds.get(refund.providerRefundId!)!, status: 'processed' as const };
    await sendWebhook(t, 'refund.processed', { refund: { entity: ent } }).expect(200);
    await sendWebhook(t, 'refund.processed', { refund: { entity: ent } }).expect(200);
    const done = (await c.client.get(`/api/v1/returns/${created.id}`).expect(200)).body as ReturnRequestView;
    expect(done.status).toBe('REFUNDED');
    const final = (await c.client.get(`/api/v1/orders/${order.id}`).expect(200)).body as OrderDetail;
    expect(final.items[0]).toMatchObject({ status: 'REFUNDED', returnRequest: { status: 'REFUNDED' } });
    expect(final.refunds).toEqual([expect.objectContaining({ id: refund.id, status: 'PROCESSED' })]);

    const audits = await t.prisma.auditLog.findMany({ where: { entityType: 'ReturnRequest', entityId: created.id }, orderBy: { createdAt: 'asc' } });
    expect(audits.map((a) => a.action)).toEqual(['return.approve', 'return.picked_up', 'return.receive']);
    expect(await t.prisma.notification.count({ where: { userId: c.user.id, title: 'Return picked up' } })).toBe(1);
  });

  it('COD: admin override flow, MANUAL refund marked processed by finance', async () => {
    const shop = await createShop(t.prisma, { pricePaise: 18_000, stock: 5 });
    const c = await createCustomer(t.app, t.prisma);
    const order = await placeCodOrder(c, t.prisma, [{ variantId: shop.variant.id, quantity: 1 }]);
    await deliverOrder(t, order.id);
    expect(await t.prisma.payment.findFirstOrThrow({ where: { orderId: order.id } })).toMatchObject({ status: 'CAPTURED', capturedAt: expect.any(Date) });
    const dbItem = await t.prisma.orderItem.findUniqueOrThrow({ where: { id: order.items[0]!.id } });

    const rr = (await c.client.post('/api/v1/returns', { orderItemId: dbItem.id, reason: 'DEFECTIVE' }).expect(201)).body as ReturnRequestView;
    expect(rr.refundAmountPaise).toBe(dbItem.netPaise);

    const support = await staffClient(t.app, t.prisma, ['ADMIN']);
    await c.client.get('/api/v1/admin/returns').expect(403);
    expect((await support.client.get(`/api/v1/admin/returns?orderNumber=${order.orderNumber}`).expect(200)).body).toMatchObject({ total: 1, items: [{ id: rr.id, paymentMethod: 'COD' }] });
    await support.client.post(`/api/v1/admin/returns/${rr.id}/approve`).expect(200);
    const received = (await support.client.post(`/api/v1/admin/returns/${rr.id}/receive`).expect(200)).body;
    expect(received).toMatchObject({ status: 'REFUND_INITIATED', itemStatus: 'REFUND_INITIATED', refund: { method: 'MANUAL', status: 'PENDING', amountPaise: dbItem.netPaise } });
    expect(rzp.calls.createRefund).toBe(0);
    expect(await stockOf(t.prisma, shop.variant.id)).toBe(5);

    const refund = await t.prisma.refund.findFirstOrThrow({ where: { returnRequestId: rr.id } });
    await support.client.post(`/api/v1/admin/refunds/${refund.id}/retry`).expect(409); // not a Razorpay refund
    await support.client.post(`/api/v1/admin/refunds/${refund.id}/mark-processed`, {}).expect(400);
    const marked = (await support.client.post(`/api/v1/admin/refunds/${refund.id}/mark-processed`, { reference: 'UPI-REF-9988' }).expect(200)).body;
    expect(marked).toMatchObject({ status: 'PROCESSED', reference: 'UPI-REF-9988', method: 'MANUAL' });
    await support.client.post(`/api/v1/admin/refunds/${refund.id}/mark-processed`, { reference: 'UPI-REF-9988' }).expect(409);

    const final = (await c.client.get(`/api/v1/orders/${order.id}`).expect(200)).body as OrderDetail;
    expect(final.items[0]!.status).toBe('REFUNDED');
    expect((await c.client.get(`/api/v1/returns/${rr.id}`).expect(200)).body.status).toBe('REFUNDED');
    const audits = await t.prisma.auditLog.findMany({ where: { actorId: support.user.id } });
    expect(audits.map((a) => a.action).sort()).toEqual(['refund.mark_processed', 'return.approve', 'return.receive']);
  });

  it('reject, withdraw, closed window and non-returnable items', async () => {
    const shop = await createShop(t.prisma, { pricePaise: 12_000, stock: 10 });
    const c = await createCustomer(t.app, t.prisma);
    const order = await placeCodOrder(c, t.prisma, [{ variantId: shop.variant.id, quantity: 1 }]);
    await deliverOrder(t, order.id);
    const itemId = order.items[0]!.id;
    const seller = await sellerOwnerClient(t.app, shop.sellerUser);

    // withdraw while REQUESTED
    const r1 = (await c.client.post('/api/v1/returns', { orderItemId: itemId, reason: 'SIZE_FIT_ISSUE' }).expect(201)).body;
    const other = await createCustomer(t.app, t.prisma);
    await other.client.post(`/api/v1/returns/${r1.id}/cancel`).expect(404);
    const withdrawn = (await c.client.post(`/api/v1/returns/${r1.id}/cancel`).expect(200)).body as ReturnRequestView;
    expect(withdrawn.status).toBe('CANCELLED');
    expect((await t.prisma.orderItem.findUniqueOrThrow({ where: { id: itemId } })).status).toBe('DELIVERED');
    await c.client.post(`/api/v1/returns/${r1.id}/cancel`).expect(409);

    // a new request after withdrawing, rejected by the seller
    const r2 = (await c.client.post('/api/v1/returns', { orderItemId: itemId, reason: 'NOT_AS_DESCRIBED' }).expect(201)).body;
    await seller.post(`/api/v1/seller/returns/${r2.id}/reject`, {}).expect(400);
    const rejected = (await seller.post(`/api/v1/seller/returns/${r2.id}/reject`, { reason: 'Item shows signs of use' }).expect(200)).body;
    expect(rejected).toMatchObject({ status: 'REJECTED', itemStatus: 'DELIVERED', resolutionNote: 'Item shows signs of use' });
    expect(await t.prisma.notification.count({ where: { userId: c.user.id, title: 'Return request declined' } })).toBe(1);
    await seller.post(`/api/v1/seller/returns/${r2.id}/approve`).expect(409);

    // the window has closed
    await t.prisma.orderItem.update({ where: { id: itemId }, data: { returnWindowEndsAt: new Date(Date.now() - 60_000) } });
    const closed = await c.client.post('/api/v1/returns', { orderItemId: itemId, reason: 'NOT_AS_DESCRIBED' }).expect(422);
    expect(closed.body.code).toBe('NOT_RETURNABLE');
    const view = (await c.client.get(`/api/v1/orders/${order.id}`).expect(200)).body as OrderDetail;
    expect(view.items[0]!.canReturn).toBe(false);

    // non-returnable product
    const nr = await createShop(t.prisma, { pricePaise: 5_000, stock: 5 });
    await t.prisma.product.update({ where: { id: nr.product.id }, data: { isReturnable: false } });
    const o2 = await placeCodOrder(c, t.prisma, [{ variantId: nr.variant.id, quantity: 1 }]);
    await deliverOrder(t, o2.id);
    const nope = await c.client.post('/api/v1/returns', { orderItemId: o2.items[0]!.id, reason: 'DAMAGED' }).expect(422);
    expect(nope.body.code).toBe('NOT_RETURNABLE');
  });
});
