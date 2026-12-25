import { addIstDays, istDateString } from '../src/modules/commissions/finance-utils.js';
import { SellersModule } from '../src/modules/sellers/sellers.module.js';
import type { BearerClient } from './helpers/clients.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createProduct, createUser } from './helpers/factories.js';
import { createOrderWithItems, createSale, itemOf, sellerWithClient } from './helpers/sellers-fixtures.js';

const DAY = 86_400_000;

/**
 * Known fixture (seller S; amounts in paise; "now" = fixture creation time):
 *   O1 now      P1v0 ×2 @1000.00  CONFIRMED                         → 200000
 *   O2 now      P2v0 ×1 @500.00   CANCELLED   (excluded from revenue)
 *               P1v0 ×1 @1000.00  PACKED                            → 100000
 *   O3 now−3d   P1v1 ×1 @1200.00  DELIVERED                         → 120000
 *   O7 now−5d   P1v0 ×1 @1000.00  RETURN_REQUESTED (open return)    → 100000
 *   O4 now−10d  P2v0 ×1 @700.00   RETURNED (closed return)          →  70000
 *   O5 now−40d  P1v0 ×1 @1000.00  DELIVERED (outside 30 days)       → 100000
 *   O6 now      P1v0 ×5           unconfirmed online order (excluded everywhere)
 *   + another seller's confirmed order today (excluded everywhere)
 */
describe('Seller dashboard & analytics (e2e)', () => {
  let t: TestApp;
  let seller: BearerClient;
  let sellerId: string;
  let otherSeller: BearerClient;
  let p1: Awaited<ReturnType<typeof createProduct>>;
  let p2: Awaited<ReturnType<typeof createProduct>>;
  let today: string;
  const pendingCommissionIds: string[] = [];

  beforeAll(async () => {
    t = await createTestApp({ features: [SellersModule] });
    await t.reset();
    const s = await sellerWithClient(t.app, t.prisma);
    seller = s.client;
    sellerId = s.seller.id;
    const o = await sellerWithClient(t.app, t.prisma);
    otherSeller = o.client;

    p1 = await createProduct(t.prisma, sellerId, { title: 'Redmi Note 15', variants: 2, stock: 10 });
    p2 = await createProduct(t.prisma, sellerId, { title: 'Boat Earbuds', stock: 0 });
    await t.prisma.inventory.update({ where: { variantId: p1.variants[0]!.id }, data: { stock: 3 } }); // low (threshold 5)
    const draft = await createProduct(t.prisma, sellerId, { title: 'Draft product', stock: 0 });
    await t.prisma.product.update({ where: { id: draft.product.id }, data: { status: 'DRAFT' } });
    const otherProduct = await createProduct(t.prisma, o.seller.id, { stock: 0 });

    const c1 = await createUser(t.prisma);
    const c2 = await createUser(t.prisma);
    const now = new Date();
    today = istDateString(now);

    const o1 = await createSale(t.prisma, c1.id, itemOf(p1, { quantity: 2, unitPricePaise: 100_000, status: 'CONFIRMED' }), { createdAt: now });
    const o2 = await createOrderWithItems(t.prisma, {
      customerId: c1.id,
      createdAt: now,
      items: [
        itemOf(p2, { unitPricePaise: 50_000, status: 'CANCELLED', commission: { status: 'REVERSED' } }),
        itemOf(p1, { unitPricePaise: 100_000, status: 'PACKED' }),
      ],
    });
    await createSale(
      t.prisma,
      c2.id,
      itemOf(p1, { variantIndex: 1, unitPricePaise: 120_000, status: 'DELIVERED', deliveredAt: new Date(now.getTime() - 2 * DAY), commission: { status: 'ELIGIBLE' } }),
      { createdAt: new Date(now.getTime() - 3 * DAY) },
    );
    const o7 = await createSale(
      t.prisma,
      c2.id,
      itemOf(p1, { unitPricePaise: 100_000, status: 'RETURN_REQUESTED', deliveredAt: new Date(now.getTime() - 4 * DAY) }),
      { createdAt: new Date(now.getTime() - 5 * DAY) },
    );
    const o4 = await createSale(
      t.prisma,
      c1.id,
      itemOf(p2, { unitPricePaise: 70_000, status: 'RETURNED', deliveredAt: new Date(now.getTime() - 9 * DAY), commission: { status: 'REVERSED' } }),
      { createdAt: new Date(now.getTime() - 10 * DAY) },
    );
    await createSale(
      t.prisma,
      c1.id,
      itemOf(p1, { unitPricePaise: 100_000, status: 'DELIVERED', deliveredAt: new Date(now.getTime() - 38 * DAY), commission: { status: 'PAID' } }),
      { createdAt: new Date(now.getTime() - 40 * DAY) },
    );
    await createSale(t.prisma, c2.id, itemOf(p1, { quantity: 5, unitPricePaise: 100_000, status: 'PENDING_PAYMENT', commission: false }), { createdAt: now, confirmed: false });
    await createSale(t.prisma, c1.id, itemOf(otherProduct, { unitPricePaise: 99_900, status: 'CONFIRMED' }), { createdAt: now });
    pendingCommissionIds.push(o1.item.commission!.id, o2.items[1]!.commission!.id, o7.item.commission!.id);

    await t.prisma.returnRequest.create({
      data: { orderId: o7.order.id, orderItemId: o7.item.id, userId: c2.id, sellerId, quantity: 1, reason: 'DEFECTIVE', status: 'REQUESTED' },
    });
    await t.prisma.returnRequest.create({
      data: { orderId: o4.order.id, orderItemId: o4.item.id, userId: c1.id, sellerId, quantity: 1, reason: 'DAMAGED', status: 'RECEIVED' },
    });
    await t.prisma.review.createMany({
      data: [
        { productId: p1.product.id, userId: c1.id, rating: 5, status: 'APPROVED' },
        { productId: p2.product.id, userId: c1.id, rating: 4, status: 'APPROVED' },
        { productId: p1.product.id, userId: c2.id, rating: 1, status: 'PENDING' },
      ],
    });
  });
  afterAll(async () => t.close());

  it('GET /seller/dashboard returns KPIs for the known fixture', async () => {
    const res = await seller.get('/api/v1/seller/dashboard').expect(200);
    const pending = await t.prisma.commission.aggregate({ where: { id: { in: pendingCommissionIds } }, _sum: { netPayablePaise: true } });
    const eligible = await t.prisma.commission.aggregate({ where: { sellerId, status: 'ELIGIBLE' }, _sum: { netPayablePaise: true } });
    const paid = await t.prisma.commission.aggregate({ where: { sellerId, status: 'PAID' }, _sum: { netPayablePaise: true } });
    expect(res.body).toMatchObject({
      today,
      ordersToday: 2,
      pendingShipments: 2,
      revenue: { todayPaise: 300_000, last7DaysPaise: 520_000, last30DaysPaise: 590_000 },
      activeProducts: 2,
      lowStockVariants: 2,
      outOfStockVariants: 1,
      rating: { average: 4.5, count: 2 },
      openReturns: 1,
      payouts: {
        pending: { count: 3, amountPaise: pending._sum.netPayablePaise },
        eligible: { count: 1, amountPaise: eligible._sum.netPayablePaise },
        inPayout: { count: 0, amountPaise: 0 },
        paid: { count: 1, amountPaise: paid._sum.netPayablePaise },
      },
    });
    expect(pending._sum.netPayablePaise).toBeGreaterThan(0);
  });

  it('another seller only sees their own numbers', async () => {
    const res = await otherSeller.get('/api/v1/seller/dashboard').expect(200);
    expect(res.body).toMatchObject({ ordersToday: 1, pendingShipments: 1, revenue: { todayPaise: 99_900 }, activeProducts: 1, openReturns: 0, rating: { average: null, count: 0 } });
  });

  it('GET /seller/analytics (default: last 30 IST days) returns the series, top products, statuses and rates', async () => {
    const res = await seller.get('/api/v1/seller/analytics').expect(200);
    const b = res.body;
    expect(b.from).toBe(addIstDays(today, -29));
    expect(b.to).toBe(today);
    expect(b.totals).toEqual({ revenuePaise: 590_000, orders: 5, units: 6, averageOrderValuePaise: 118_000 });

    expect(b.series).toHaveLength(30);
    expect(b.series[0].date).toBe(b.from);
    expect(b.series[29].date).toBe(today);
    const day = (offset: number) => b.series.find((d: { date: string }) => d.date === addIstDays(today, offset));
    expect(day(0)).toEqual({ date: today, revenuePaise: 300_000, orders: 2, units: 3 });
    expect(day(-3)).toMatchObject({ revenuePaise: 120_000, orders: 1, units: 1 });
    expect(day(-5)).toMatchObject({ revenuePaise: 100_000, orders: 1, units: 1 });
    expect(day(-10)).toMatchObject({ revenuePaise: 70_000, orders: 1, units: 1 });
    expect(day(-1)).toMatchObject({ revenuePaise: 0, orders: 0, units: 0 });
    expect(b.series.reduce((s: number, d: { revenuePaise: number }) => s + d.revenuePaise, 0)).toBe(590_000);

    expect(b.topProducts).toEqual([
      { productId: p1.product.id, title: 'Redmi Note 15', slug: p1.product.slug, imageUrl: null, revenuePaise: 520_000, units: 5, orders: 4 },
      { productId: p2.product.id, title: 'Boat Earbuds', slug: p2.product.slug, imageUrl: null, revenuePaise: 70_000, units: 1, orders: 1 },
    ]);
    const byStatus = Object.fromEntries(b.ordersByStatus.map((s: { status: string; orders: number; items: number }) => [s.status, [s.orders, s.items]]));
    expect(byStatus).toEqual({
      CONFIRMED: [1, 1],
      PACKED: [1, 1],
      CANCELLED: [1, 1],
      DELIVERED: [1, 1],
      RETURN_REQUESTED: [1, 1],
      RETURNED: [1, 1],
    });
    expect(b.returns).toEqual({ returnedItems: 2, deliveredItems: 3, rateBps: 6667 });
    expect(b.cancellations).toEqual({ cancelledItems: 1, totalItems: 6, rateBps: 1667 });
  });

  it('honours from/to (inclusive IST days) and validates the range', async () => {
    const from = addIstDays(today, -12);
    const to = addIstDays(today, -4);
    const res = await seller.get(`/api/v1/seller/analytics?from=${from}&to=${to}`).expect(200);
    expect(res.body).toMatchObject({ from, to, totals: { revenuePaise: 170_000, orders: 2, units: 2 } });
    expect(res.body.series).toHaveLength(9);
    expect(res.body.topProducts.map((p: { productId: string }) => p.productId)).toEqual([p1.product.id, p2.product.id]);

    const inverted = await seller.get(`/api/v1/seller/analytics?from=${to}&to=${from}`).expect(400);
    expect(inverted.body.code).toBe('VALIDATION_FAILED');
    const malformed = await seller.get('/api/v1/seller/analytics?from=25-12-2026').expect(400);
    expect(malformed.body.code).toBe('VALIDATION_FAILED');
    const tooLong = await seller.get('/api/v1/seller/analytics?from=2024-01-01&to=2026-01-01').expect(400);
    expect(tooLong.body.code).toBe('RANGE_TOO_LARGE');
  });

  it('dashboard and analytics require an approved seller', async () => {
    const pending = await sellerWithClient(t.app, t.prisma, { status: 'PENDING_REVIEW' });
    expect((await pending.client.get('/api/v1/seller/dashboard').expect(403)).body.code).toBe('SELLER_NOT_APPROVED');
    expect((await pending.client.get('/api/v1/seller/analytics').expect(403)).body.code).toBe('SELLER_NOT_APPROVED');
    await t.http().get('/api/v1/seller/dashboard').expect(401);
  });
});
