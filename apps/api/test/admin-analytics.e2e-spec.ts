import { ORDER_STATUSES } from '@rshub/shared';
import { AdminModule } from '../src/modules/admin/admin.module.js';
import { addDays, istDate, istDayStartUtc } from '../src/modules/admin/ist-dates.js';
import { actor, createOrderWithItems, type Actor } from './helpers/admin-fixtures.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createProduct, createSeller, createUser } from './helpers/factories.js';

/**
 * Known fixture (amounts in paise). Revenue = RAZORPAY captured/partially refunded/refunded OR COD not cancelled.
 *  O1 COD CONFIRMED        20_000  placed at today's IST midnight (counts as today)
 *  O2 RAZORPAY CAPTURED    24_000  placed 1 s before today's IST midnight (yesterday) — 4_000 is shipping
 *  O3 RAZORPAY CREATED     10_000  pending payment → NOT revenue
 *  O4 COD CANCELLED        10_000  → NOT revenue
 *  O5 RAZORPAY REFUNDED    20_000  today (+1h) → revenue (gross of refunds)
 *  O6 COD PROCESSING       10_000  2024-03-10T18:29:59Z = 2024-03-10 23:59:59 IST
 *  O7 RAZORPAY CAPTURED    30_000  2024-03-10T18:30:00Z = 2024-03-11 00:00:00 IST (P1 line cancelled)
 */
describe('Admin analytics (e2e)', () => {
  let t: TestApp;
  let admin: Actor;
  let finance: Actor;
  let support: Actor;
  let customer: Actor;
  const ids: Record<string, string> = {};
  const now = new Date();
  const todayStart = istDayStartUtc(istDate(now));
  const yesterdayLate = new Date(todayStart.getTime() - 1000);

  beforeAll(async () => {
    t = await createTestApp({ features: [AdminModule] });
    await t.reset();
    admin = await actor(t.app, t.prisma, ['SUPER_ADMIN']);
    finance = await actor(t.app, t.prisma, ['FINANCE']);
    support = await actor(t.app, t.prisma, ['SUPPORT']);
    customer = await actor(t.app, t.prisma, ['CUSTOMER']);

    const s1 = (await createSeller(t.prisma)).seller;
    const s2 = (await createSeller(t.prisma)).seller;
    await createSeller(t.prisma, { status: 'PENDING_REVIEW' });
    const s4 = (await createSeller(t.prisma)).seller;
    await t.prisma.seller.update({ where: { id: s4.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });

    const p1 = await createProduct(t.prisma, s1.id, { categorySlug: 'mobiles', pricePaise: 10_000, mrpPaise: 12_000, title: 'Phone One' });
    const p2 = await createProduct(t.prisma, s2.id, { categorySlug: 'laptops', pricePaise: 20_000, mrpPaise: 25_000, title: 'Laptop Two' });
    const p3 = await createProduct(t.prisma, s1.id, { categorySlug: 'mobiles' });
    await t.prisma.product.update({ where: { id: p3.product.id }, data: { status: 'PENDING_REVIEW' } });
    await createProduct(t.prisma, s2.id, { categorySlug: 'books', stock: 0 });
    ids.p1 = p1.product.id;
    ids.p2 = p2.product.id;
    ids.s1 = s1.id;
    ids.s2 = s2.id;

    const c1 = await createUser(t.prisma);
    const c2 = await createUser(t.prisma);
    const P1 = { product: p1.product, variant: p1.variants[0]! };
    const P2 = { product: p2.product, variant: p2.variants[0]! };

    await createOrderWithItems(t.prisma, { userId: c1.id, items: [{ ...P1, quantity: 2 }], status: 'CONFIRMED', placedAt: todayStart });
    await createOrderWithItems(t.prisma, {
      userId: c1.id, items: [P2], status: 'DELIVERED', paymentMethod: 'RAZORPAY', paymentStatus: 'CAPTURED', placedAt: yesterdayLate, shippingPaise: 4_000,
    });
    await createOrderWithItems(t.prisma, { userId: c2.id, items: [P1], status: 'PENDING_PAYMENT', paymentMethod: 'RAZORPAY', paymentStatus: 'CREATED' });
    await createOrderWithItems(t.prisma, { userId: c2.id, items: [P1], status: 'CANCELLED' });
    const o5 = await createOrderWithItems(t.prisma, {
      userId: c2.id, items: [P2], status: 'REFUNDED', paymentMethod: 'RAZORPAY', paymentStatus: 'REFUNDED', placedAt: new Date(todayStart.getTime() + 3_600_000),
    });
    await createOrderWithItems(t.prisma, { userId: c2.id, items: [P1], status: 'PROCESSING', placedAt: new Date('2024-03-10T18:29:59Z') });
    await createOrderWithItems(t.prisma, {
      userId: c1.id,
      items: [P2, { ...P1, status: 'CANCELLED' }],
      status: 'PACKED',
      paymentMethod: 'RAZORPAY',
      paymentStatus: 'CAPTURED',
      placedAt: new Date('2024-03-10T18:30:00Z'),
    });
    await t.prisma.refund.create({ data: { orderId: o5.id, amountPaise: 5_000, status: 'PENDING' } });
    await t.prisma.refund.create({ data: { orderId: o5.id, amountPaise: 20_000, status: 'PROCESSED', processedAt: new Date() } });
  });
  afterAll(async () => t.close());

  describe('RBAC', () => {
    const paths = ['overview', 'sales', 'top-products', 'top-sellers', 'orders-by-status', 'payment-methods', 'categories'];

    it('requires a session', async () => {
      expect((await t.http().get('/api/v1/admin/analytics/overview').expect(401)).body.code).toBe('UNAUTHENTICATED');
    });

    it('denies customers and staff roles without analytics.read on every report', async () => {
      for (const p of paths) {
        expect((await customer.client.get(`/api/v1/admin/analytics/${p}`).expect(403)).body.code).toBe('FORBIDDEN');
        expect((await support.client.get(`/api/v1/admin/analytics/${p}`).expect(403)).body.code).toBe('FORBIDDEN');
      }
    });

    it('allows roles holding analytics.read (FINANCE)', async () => {
      await finance.client.get('/api/v1/admin/analytics/overview').expect(200);
    });
  });

  it('GET /overview computes revenue (IST today/month), orders, AOV, customers, sellers, products and refunds', async () => {
    const res = await admin.client.get('/api/v1/admin/analytics/overview').expect(200);
    const sameMonth = istDate(yesterdayLate).slice(0, 7) === istDate(now).slice(0, 7);
    expect(res.body).toEqual({
      revenue: { totalPaise: 104_000, todayPaise: 40_000, monthPaise: sameMonth ? 64_000 : 40_000 },
      orders: { total: 5, today: 2, pending: 3 },
      aovPaise: 20_800,
      // 2 shoppers + 4 seller owners + the CUSTOMER actor (staff accounts hold no CUSTOMER role)
      customers: 7,
      sellers: { total: 4, pending: 1, approved: 2, suspended: 1 },
      products: { active: 3, pendingReview: 1, outOfStock: 1 },
      refunds: { pendingCount: 1, processedPaise: 20_000 },
    });
  });

  it('GET /sales buckets by IST day across the 18:30 UTC boundary and zero-fills', async () => {
    const res = await admin.client.get('/api/v1/admin/analytics/sales?from=2024-03-09&to=2024-03-12').expect(200);
    expect(res.body).toEqual({
      from: '2024-03-09',
      to: '2024-03-12',
      granularity: 'day',
      series: [
        { date: '2024-03-09', revenuePaise: 0, orders: 0, units: 0 },
        { date: '2024-03-10', revenuePaise: 10_000, orders: 1, units: 1 },
        { date: '2024-03-11', revenuePaise: 30_000, orders: 1, units: 1 },
        { date: '2024-03-12', revenuePaise: 0, orders: 0, units: 0 },
      ],
    });
  });

  it('GET /sales supports month granularity and validates ranges', async () => {
    const res = await admin.client.get('/api/v1/admin/analytics/sales?from=2024-02-15&to=2024-04-02&granularity=month').expect(200);
    expect(res.body.series).toEqual([
      { date: '2024-02-01', revenuePaise: 0, orders: 0, units: 0 },
      { date: '2024-03-01', revenuePaise: 40_000, orders: 2, units: 2 },
      { date: '2024-04-01', revenuePaise: 0, orders: 0, units: 0 },
    ]);
    expect((await admin.client.get('/api/v1/admin/analytics/sales?from=2024-03-12&to=2024-03-01').expect(400)).body.code).toBe('INVALID_DATE_RANGE');
    expect((await admin.client.get('/api/v1/admin/analytics/sales?from=2023-01-01&to=2024-03-01').expect(400)).body.code).toBe('INVALID_DATE_RANGE');
    expect((await admin.client.get('/api/v1/admin/analytics/sales?from=2024-02-30').expect(400)).body.code).toBe('VALIDATION_FAILED');
    expect((await admin.client.get('/api/v1/admin/analytics/sales?granularity=week').expect(400)).body.code).toBe('VALIDATION_FAILED');
  });

  it('defaults /sales to the last 30 IST days ending today', async () => {
    const res = await admin.client.get('/api/v1/admin/analytics/sales').expect(200);
    expect(res.body.to).toBe(istDate());
    expect(res.body.series).toHaveLength(30);
    const today = res.body.series.at(-1);
    expect(today).toMatchObject({ date: istDate(), revenuePaise: 40_000, orders: 2 });
  });

  const fullRange = () => `from=2024-01-01&to=${addDays(istDate(), 1)}`;

  it('GET /top-products ranks by item revenue of revenue orders (cancelled lines excluded)', async () => {
    const res = await admin.client.get(`/api/v1/admin/analytics/top-products?${fullRange()}&limit=5`).expect(200);
    expect(res.body.items).toEqual([
      expect.objectContaining({ productId: ids.p2, title: 'Laptop Two', units: 3, orders: 3, revenuePaise: 60_000, sellerId: ids.s2 }),
      expect.objectContaining({ productId: ids.p1, title: 'Phone One', units: 3, orders: 2, revenuePaise: 30_000, sellerId: ids.s1 }),
    ]);
    const one = await admin.client.get(`/api/v1/admin/analytics/top-products?${fullRange()}&limit=1`).expect(200);
    expect(one.body.items).toHaveLength(1);
  });

  it('GET /top-sellers ranks sellers by item revenue', async () => {
    const res = await admin.client.get(`/api/v1/admin/analytics/top-sellers?${fullRange()}`).expect(200);
    expect(res.body.items.map((s: { sellerId: string; revenuePaise: number; status: string }) => [s.sellerId, s.revenuePaise, s.status])).toEqual([
      [ids.s2, 60_000, 'APPROVED'],
      [ids.s1, 30_000, 'APPROVED'],
    ]);
  });

  it('GET /categories rolls item revenue up to top-level categories (zero-filled)', async () => {
    const res = await admin.client.get(`/api/v1/admin/analytics/categories?${fullRange()}`).expect(200);
    const roots = await t.prisma.category.count({ where: { parentId: null } });
    expect(res.body.items).toHaveLength(roots);
    expect(res.body.items[0]).toMatchObject({ slug: 'electronics', revenuePaise: 60_000, units: 3 });
    expect(res.body.items[1]).toMatchObject({ slug: 'mobiles', revenuePaise: 30_000, units: 3 });
    expect(res.body.items.slice(2).every((c: { revenuePaise: number }) => c.revenuePaise === 0)).toBe(true);
  });

  it('GET /payment-methods splits revenue orders by method', async () => {
    const res = await admin.client.get(`/api/v1/admin/analytics/payment-methods?${fullRange()}`).expect(200);
    expect(res.body.items).toEqual([
      { method: 'RAZORPAY', orders: 3, revenuePaise: 74_000 },
      { method: 'COD', orders: 2, revenuePaise: 30_000 },
    ]);
  });

  it('GET /orders-by-status counts every order placed in the range, all statuses present', async () => {
    const res = await admin.client.get(`/api/v1/admin/analytics/orders-by-status?${fullRange()}`).expect(200);
    expect(res.body.items).toHaveLength(ORDER_STATUSES.length);
    const counts = Object.fromEntries(res.body.items.map((i: { status: string; count: number }) => [i.status, i.count]));
    expect(counts).toMatchObject({ CONFIRMED: 1, DELIVERED: 1, PENDING_PAYMENT: 1, CANCELLED: 1, REFUNDED: 1, PROCESSING: 1, PACKED: 1, SHIPPED: 0 });
    // the IST boundary applies to range filters too: only O6 falls on 2024-03-10 IST
    const day = await admin.client.get('/api/v1/admin/analytics/orders-by-status?from=2024-03-10&to=2024-03-10').expect(200);
    const dayCounts = Object.fromEntries(day.body.items.map((i: { status: string; count: number }) => [i.status, i.count]));
    expect(dayCounts.PROCESSING).toBe(1);
    expect(dayCounts.PACKED).toBe(0);
  });
});
