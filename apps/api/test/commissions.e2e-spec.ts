import { CommissionsModule } from '../src/modules/commissions/commissions.module.js';
import { addIstDays, istDateString } from '../src/modules/commissions/finance-utils.js';
import { CommissionSnapshotService } from '../src/modules/order-state/commission-snapshot.service.js';
import type { BearerClient } from './helpers/clients.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createProduct, createUser, userClient } from './helpers/factories.js';
import { createOrderWithItems, createSale, itemOf, parseCsv, sellerWithClient } from './helpers/sellers-fixtures.js';

const DAY = 86_400_000;

describe('Commission rules, settlement lines & reports (e2e)', () => {
  let t: TestApp;
  let finance: BearerClient;
  let financeId: string;
  let sellerA: { id: string; client: BearerClient; storeName: string };
  let sellerB: { id: string; client: BearerClient };
  let mobiles: { id: string; name: string; parentId: string | null };
  let customerId: string;
  const rules: Record<string, string> = {};

  beforeAll(async () => {
    t = await createTestApp({ features: [CommissionsModule] });
    await t.reset();
    const f = await userClient(t.app, t.prisma, ['FINANCE']);
    finance = f.client;
    financeId = f.user.id;
    const a = await sellerWithClient(t.app, t.prisma);
    sellerA = { id: a.seller.id, client: a.client, storeName: a.seller.storeName };
    const b = await sellerWithClient(t.app, t.prisma);
    sellerB = { id: b.seller.id, client: b.client };
    mobiles = await t.prisma.category.findUniqueOrThrow({ where: { slug: 'mobiles' }, select: { id: true, name: true, parentId: true } });
    customerId = (await createUser(t.prisma)).id;
  });
  afterAll(async () => t.close());

  // ── rules CRUD ─────────────────────────────────────────────────────────
  describe('commission rules', () => {
    it('requires commissions.manage', async () => {
      const customer = (await userClient(t.app, t.prisma)).client;
      await customer.get('/api/v1/admin/commission-rules').expect(403);
      const support = (await userClient(t.app, t.prisma, ['SUPPORT'])).client;
      await support.post('/api/v1/admin/commission-rules', { scope: 'DEFAULT', rateBps: 800 }).expect(403);
      await sellerA.client.get('/api/v1/admin/commissions').expect(403);
    });

    it('creates a DEFAULT rule; a second active DEFAULT is 409', async () => {
      const res = await finance.post('/api/v1/admin/commission-rules', { scope: 'DEFAULT', rateBps: 800, note: 'Launch rate' }).expect(201);
      expect(res.body).toMatchObject({ scope: 'DEFAULT', categoryId: null, sellerId: null, rateBps: 800, fixedFeePaise: 0, isActive: true, note: 'Launch rate', createdById: financeId });
      rules.default = res.body.id;
      const dup = await finance.post('/api/v1/admin/commission-rules', { scope: 'DEFAULT', rateBps: 900 }).expect(409);
      expect(dup.body.code).toBe('COMMISSION_RULE_EXISTS');
      expect(await t.prisma.auditLog.count({ where: { action: 'commission_rule.create', entityId: rules.default, actorId: financeId } })).toBe(1);
    });

    it('enforces scope/field consistency and the rate range', async () => {
      const noCat = await finance.post('/api/v1/admin/commission-rules', { scope: 'CATEGORY', rateBps: 500 }).expect(400);
      expect(noCat.body.code).toBe('VALIDATION_FAILED');
      expect(noCat.body.details.map((d: { path: string }) => d.path)).toEqual(['categoryId']);
      const extra = await finance.post('/api/v1/admin/commission-rules', { scope: 'DEFAULT', sellerId: sellerA.id, rateBps: 500 }).expect(400);
      expect(extra.body.details.map((d: { path: string }) => d.path)).toEqual(['sellerId']);
      const both = await finance.post('/api/v1/admin/commission-rules', { scope: 'SELLER_CATEGORY', sellerId: sellerA.id, rateBps: 500 }).expect(400);
      expect(both.body.details.map((d: { path: string }) => d.path)).toEqual(['categoryId']);
      await finance.post('/api/v1/admin/commission-rules', { scope: 'DEFAULT', rateBps: 10_001 }).expect(400);
      await finance.post('/api/v1/admin/commission-rules', { scope: 'DEFAULT', rateBps: 100, fixedFeePaise: -5 }).expect(400);
      await finance.post('/api/v1/admin/commission-rules', { scope: 'CATEGORY', categoryId: 'nope-category', rateBps: 500 }).expect(404);
      await finance.post('/api/v1/admin/commission-rules', { scope: 'SELLER', sellerId: 'nope-seller', rateBps: 500 }).expect(404);
    });

    it('creates CATEGORY / SELLER / SELLER_CATEGORY rules with names in the response', async () => {
      const cat = await finance.post('/api/v1/admin/commission-rules', { scope: 'CATEGORY', categoryId: mobiles.id, rateBps: 600, fixedFeePaise: 1_000 }).expect(201);
      expect(cat.body).toMatchObject({ scope: 'CATEGORY', categoryId: mobiles.id, categoryName: mobiles.name, sellerName: null, fixedFeePaise: 1_000 });
      rules.category = cat.body.id;
      const sc = await finance
        .post('/api/v1/admin/commission-rules', { scope: 'SELLER_CATEGORY', sellerId: sellerA.id, categoryId: mobiles.id, rateBps: 1_500 })
        .expect(201);
      expect(sc.body).toMatchObject({ sellerName: sellerA.storeName, categoryName: mobiles.name });
      rules.sellerCategory = sc.body.id;
    });

    it('concurrent duplicate creation: exactly one wins, the other is 409 (partial unique index)', async () => {
      const body = { scope: 'SELLER', sellerId: sellerA.id, rateBps: 1_200 };
      const results = await Promise.all([finance.post('/api/v1/admin/commission-rules', body), finance.post('/api/v1/admin/commission-rules', body)]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(results.find((r) => r.status === 409)!.body.code).toBe('COMMISSION_RULE_EXISTS');
      rules.seller = results.find((r) => r.status === 201)!.body.id;
      expect(await t.prisma.commissionRule.count({ where: { scope: 'SELLER', sellerId: sellerA.id, isActive: true } })).toBe(1);
    });

    it('GET /admin/commission-rules lists rules with names and filters', async () => {
      const all = await finance.get('/api/v1/admin/commission-rules').expect(200);
      expect(all.body.total).toBe(4);
      const seller = await finance.get(`/api/v1/admin/commission-rules?scope=SELLER&sellerId=${sellerA.id}`).expect(200);
      expect(seller.body.items).toHaveLength(1);
      expect(seller.body.items[0]).toMatchObject({ id: rules.seller, sellerName: sellerA.storeName, categoryName: null });
      const one = await finance.get(`/api/v1/admin/commission-rules/${rules.category}`).expect(200);
      expect(one.body.categoryName).toBe(mobiles.name);
      await finance.get('/api/v1/admin/commission-rules/unknown').expect(404);
    });

    it('rule edits never touch existing Commission rows', async () => {
      const p = await createProduct(t.prisma, sellerA.id, { categorySlug: 'mobiles' });
      const sale = await createSale(t.prisma, customerId, itemOf(p, { unitPricePaise: 200_000, commission: false }));
      const snap = t.app.get(CommissionSnapshotService);
      await t.prisma.$transaction((tx) => snap.createForOrder(tx, sale.order.id));
      const before = await t.prisma.commission.findUniqueOrThrow({ where: { orderItemId: sale.item.id } });
      expect(before).toMatchObject({ ruleId: rules.sellerCategory, rateBps: 1_500, commissionPaise: 30_000 });

      const upd = await finance.patch(`/api/v1/admin/commission-rules/${rules.sellerCategory}`, { rateBps: 500, note: 'Festive offer' }).expect(200);
      expect(upd.body).toMatchObject({ rateBps: 500, note: 'Festive offer', isActive: true });
      const after = await t.prisma.commission.findUniqueOrThrow({ where: { orderItemId: sale.item.id } });
      expect(after).toEqual(before);
      const audit = await t.prisma.auditLog.findFirstOrThrow({ where: { action: 'commission_rule.update', entityId: rules.sellerCategory } });
      expect(audit.before).toMatchObject({ rateBps: 1_500 });
      expect(audit.after).toMatchObject({ rateBps: 500 });
      await finance.patch(`/api/v1/admin/commission-rules/${rules.sellerCategory}`, {}).expect(400);
      await finance.patch(`/api/v1/admin/commission-rules/${rules.sellerCategory}`, { rateBps: 20_000 }).expect(400);
    });

    it('DELETE deactivates (idempotent); new orders fall back to the next rule', async () => {
      const res = await finance.delete(`/api/v1/admin/commission-rules/${rules.sellerCategory}`).expect(200);
      expect(res.body.isActive).toBe(false);
      await finance.delete(`/api/v1/admin/commission-rules/${rules.sellerCategory}`).expect(200);
      expect(await t.prisma.auditLog.count({ where: { action: 'commission_rule.deactivate', entityId: rules.sellerCategory } })).toBe(1);

      const p = await createProduct(t.prisma, sellerA.id, { categorySlug: 'mobiles' });
      const sale = await createSale(t.prisma, customerId, itemOf(p, { unitPricePaise: 100_000, commission: false }));
      await t.prisma.$transaction((tx) => t.app.get(CommissionSnapshotService).createForOrder(tx, sale.order.id));
      const row = await t.prisma.commission.findUniqueOrThrow({ where: { orderItemId: sale.item.id } });
      expect(row).toMatchObject({ ruleId: rules.seller, rateBps: 1_200 });
      // clean up so the report fixtures below start from a known state
      await t.prisma.commission.deleteMany({ where: { sellerId: sellerA.id } });
    });

    it('re-activating a rule that clashes with an active one is 409', async () => {
      await finance.delete(`/api/v1/admin/commission-rules/${rules.default}`).expect(200);
      const replacement = await finance.post('/api/v1/admin/commission-rules', { scope: 'DEFAULT', rateBps: 750 }).expect(201);
      const clash = await finance.patch(`/api/v1/admin/commission-rules/${rules.default}`, { isActive: true }).expect(409);
      expect(clash.body.code).toBe('COMMISSION_RULE_EXISTS');
      await finance.delete(`/api/v1/admin/commission-rules/${replacement.body.id}`).expect(200);
      await finance.patch(`/api/v1/admin/commission-rules/${rules.default}`, { isActive: true }).expect(200);
    });
  });

  // ── settlement lines & reports ─────────────────────────────────────────
  describe('settlement lines and reports', () => {
    let today: string;
    const orderNumbers: Record<string, string> = {};

    beforeAll(async () => {
      const now = new Date();
      today = istDateString(now);
      const pa = await createProduct(t.prisma, sellerA.id, { title: 'Pixel 11' });
      const pb = await createProduct(t.prisma, sellerB.id, { title: 'Galaxy Z' });
      // seller A: two lines today (PENDING, ELIGIBLE), one 5 days ago (PAID, fixed fee), one REVERSED today, one 60 days ago
      const today1 = await createOrderWithItems(t.prisma, {
        customerId,
        createdAt: now,
        items: [
          itemOf(pa, { unitPricePaise: 100_000, quantity: 2, commission: { status: 'PENDING' } }),
          itemOf(pa, { unitPricePaise: 50_000, status: 'CANCELLED', commission: { status: 'REVERSED' } }),
        ],
      });
      orderNumbers.today1 = today1.order.orderNumber;
      orderNumbers.today2 = (await createSale(t.prisma, customerId, itemOf(pa, { unitPricePaise: 30_000, commission: { status: 'ELIGIBLE', eligibleAt: now } }), { createdAt: now })).order.orderNumber;
      orderNumbers.old = (
        await createSale(t.prisma, customerId, itemOf(pa, { unitPricePaise: 80_000, status: 'DELIVERED', commission: { status: 'PAID', fixedFeePaise: 1_000 } }), {
          createdAt: new Date(now.getTime() - 5 * DAY),
        })
      ).order.orderNumber;
      orderNumbers.ancient = (await createSale(t.prisma, customerId, itemOf(pa, { unitPricePaise: 10_000, commission: { status: 'PAID' } }), { createdAt: new Date(now.getTime() - 60 * DAY) })).order.orderNumber;
      // seller B
      orderNumbers.b = (await createSale(t.prisma, customerId, itemOf(pb, { unitPricePaise: 500_000, commission: { status: 'ELIGIBLE' } }), { createdAt: now })).order.orderNumber;
    });

    it('GET /seller/commissions: own lines only, newest first, with order number and item title', async () => {
      const res = await sellerA.client.get(`/api/v1/seller/commissions?sellerId=${sellerB.id}&pageSize=50`).expect(200);
      expect(res.body.total).toBe(5);
      expect(res.body.items.every((l: { sellerId: string }) => l.sellerId === sellerA.id)).toBe(true);
      expect(res.body.items.map((l: { orderNumber: string }) => l.orderNumber)).not.toContain(orderNumbers.b);
      const line = res.body.items.find((l: { orderNumber: string; status: string }) => l.orderNumber === orderNumbers.today2);
      expect(line).toMatchObject({ itemTitle: 'Pixel 11', quantity: 1, status: 'ELIGIBLE', grossPaise: 30_000, commissionPaise: 3_000, rateBps: 1000, payoutId: null });
      expect(line.eligibleAt).toBeTruthy();
      expect(res.body.items.at(-1).orderNumber).toBe(orderNumbers.ancient);

      const eligible = await sellerA.client.get('/api/v1/seller/commissions?status=ELIGIBLE').expect(200);
      expect(eligible.body.items.map((l: { orderNumber: string }) => l.orderNumber)).toEqual([orderNumbers.today2]);
      const dated = await sellerA.client.get(`/api/v1/seller/commissions?from=${addIstDays(today, -6)}&to=${addIstDays(today, -1)}`).expect(200);
      expect(dated.body.items.map((l: { orderNumber: string }) => l.orderNumber)).toEqual([orderNumbers.old]);
      const paged = await sellerA.client.get('/api/v1/seller/commissions?pageSize=2&page=2').expect(200);
      expect(paged.body).toMatchObject({ total: 5, page: 2, pageSize: 2, totalPages: 3 });
      expect(paged.body.items).toHaveLength(2);
      await sellerA.client.get('/api/v1/seller/commissions?status=WHATEVER').expect(400);
    });

    it('GET /seller/commission-report aggregates the range (REVERSED excluded)', async () => {
      const res = await sellerA.client.get('/api/v1/seller/commission-report').expect(200);
      const lines = await t.prisma.commission.findMany({
        where: { sellerId: sellerA.id, status: { not: 'REVERSED' }, orderItem: { order: { orderNumber: { not: orderNumbers.ancient } } } },
      });
      expect(lines).toHaveLength(3);
      const sum = (k: 'grossPaise' | 'commissionPaise' | 'fixedFeePaise' | 'gstOnFeesPaise' | 'tcsPaise' | 'tdsPaise' | 'netPayablePaise') =>
        lines.reduce((s, l) => s + l[k], 0);
      expect(res.body).toMatchObject({
        from: addIstDays(today, -29),
        to: today,
        totals: {
          count: 3,
          grossPaise: 310_000,
          commissionPaise: 31_000,
          fixedFeePaise: 1_000,
          gstOnFeesPaise: sum('gstOnFeesPaise'),
          tcsPaise: sum('tcsPaise'),
          tdsPaise: sum('tdsPaise'),
          netPayablePaise: sum('netPayablePaise'),
        },
        reversed: { count: 1, grossPaise: 50_000 },
      });
      expect(res.body.totals.netPayablePaise).toBe(
        sum('grossPaise') - sum('commissionPaise') - sum('fixedFeePaise') - sum('gstOnFeesPaise') - sum('tcsPaise') - sum('tdsPaise'),
      );
      const byStatus = Object.fromEntries(res.body.byStatus.map((b: { status: string; count: number }) => [b.status, b.count]));
      expect(byStatus).toEqual({ PENDING: 1, ELIGIBLE: 1, IN_PAYOUT: 0, PAID: 1, REVERSED: 1 });

      const wide = await sellerA.client.get(`/api/v1/seller/commission-report?from=${addIstDays(today, -90)}&to=${today}`).expect(200);
      expect(wide.body.totals.count).toBe(4);
      expect((await sellerA.client.get('/api/v1/seller/commission-report?from=2020-01-01&to=2026-01-01').expect(400)).body.code).toBe('RANGE_TOO_LARGE');
    });

    it('?format=csv downloads the statement with one row per line plus a TOTAL row', async () => {
      const res = await sellerA.client.get('/api/v1/seller/commission-report?format=csv').expect(200);
      expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
      expect(res.headers['content-disposition']).toBe(`attachment; filename="rshub-commission-report-${addIstDays(today, -29)}-to-${today}.csv"`);
      expect(res.text.startsWith('\uFEFF')).toBe(true);
      const rows = parseCsv(res.text);
      expect(rows[0]).toEqual([
        'Date (UTC)', 'Order number', 'Item', 'SKU', 'Qty', 'Item status', 'Settlement status', 'Commission rate (%)',
        'Gross (INR)', 'Commission (INR)', 'Fixed fee (INR)', 'GST on fees (INR)', 'TCS (INR)', 'TDS (INR)', 'Net payable (INR)',
        'Eligible at (UTC)', 'Payout reference',
      ]);
      expect(rows).toHaveLength(1 + 4 + 1); // header + 4 lines in range (incl. reversed) + total
      expect(rows.slice(1, -1).map((r) => r[1])).not.toContain(orderNumbers.b);
      const total = rows.at(-1)!;
      expect(total[0]).toContain('TOTAL');
      expect(total[4]).toBe('3');
      expect(total[8]).toBe('3100.00');
      expect(total[9]).toBe('310.00');
      const pixel = rows.find((r) => r[1] === orderNumbers.today2)!;
      expect(pixel.slice(6, 10)).toEqual(['ELIGIBLE', '10.00', '300.00', '30.00']);
    });

    it('seller finance endpoints require an approved seller', async () => {
      const pending = await sellerWithClient(t.app, t.prisma, { status: 'PENDING_REVIEW' });
      await pending.client.get('/api/v1/seller/commissions').expect(403);
      await pending.client.get('/api/v1/seller/commission-report').expect(403);
    });

    it('GET /admin/commissions lists every seller with seller/status/date filters', async () => {
      const all = await finance.get('/api/v1/admin/commissions?pageSize=100').expect(200);
      expect(all.body.total).toBe(6);
      const b = await finance.get(`/api/v1/admin/commissions?sellerId=${sellerB.id}`).expect(200);
      expect(b.body.items).toHaveLength(1);
      expect(b.body.items[0]).toMatchObject({ orderNumber: orderNumbers.b, sellerName: expect.any(String), grossPaise: 500_000 });
      const eligible = await finance.get('/api/v1/admin/commissions?status=ELIGIBLE').expect(200);
      expect(eligible.body.total).toBe(2);
      const today_ = await finance.get(`/api/v1/admin/commissions?from=${today}&to=${today}`).expect(200);
      expect(today_.body.total).toBe(4);
    });

    it('GET /admin/commissions/summary reports platform revenue, GST on fees and TCS/TDS', async () => {
      const res = await finance.get(`/api/v1/admin/commissions/summary?from=${addIstDays(today, -29)}&to=${today}`).expect(200);
      const lines = await t.prisma.commission.findMany({
        where: { status: { not: 'REVERSED' }, createdAt: { gte: new Date(Date.now() - 20 * DAY) } },
      });
      const sum = (k: 'gstOnFeesPaise' | 'tcsPaise' | 'tdsPaise' | 'netPayablePaise') => lines.reduce((s, l) => s + l[k], 0);
      expect(res.body).toMatchObject({
        totals: { count: 4, grossPaise: 810_000, commissionPaise: 81_000, fixedFeePaise: 1_000, netPayablePaise: sum('netPayablePaise') },
        platformRevenuePaise: 82_000,
        gstOnFeesPaise: sum('gstOnFeesPaise'),
        tcsCollectedPaise: sum('tcsPaise'),
        tdsCollectedPaise: sum('tdsPaise'),
        reversed: { count: 1, grossPaise: 50_000 },
        sellerCount: 2,
      });
      expect(res.body.gstOnFeesPaise).toBe(Math.round(82_000 * 0.18) + 0); // 18% GST on commission + fees, per line rounding
      const empty = await finance.get('/api/v1/admin/commissions/summary?from=2020-01-01&to=2020-01-31').expect(200);
      expect(empty.body.totals.count).toBe(0);
      expect(empty.body.sellerCount).toBe(0);
    });
  });
});
