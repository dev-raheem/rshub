import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { Paginated } from '@rshub/shared';
import type {
  AdminCouponDetail,
  AvailableCoupon,
  CouponView,
} from '../src/modules/coupons/coupon-dto.js';
import { CouponsModule } from '../src/modules/coupons/coupons.module.js';
import type { BearerClient } from './helpers/clients.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createCoupon, redeemCoupon, sellerClient } from './helpers/cart-fixtures.js';
import { userClient } from './helpers/factories.js';

const DAY = 86_400_000;

describe('Coupons (e2e)', () => {
  let t: TestApp;
  let admin: BearerClient;
  let adminId: string;

  beforeAll(async () => {
    t = await createTestApp({ features: [CouponsModule] });
    await t.reset();
    const a = await userClient(t.app, t.prisma, ['ADMIN']);
    admin = a.client;
    adminId = a.user.id;
  });
  afterAll(async () => t.close());

  const audits = (action: string, entityId: string) =>
    t.prisma.auditLog.findMany({ where: { action, entityId }, orderBy: { createdAt: 'asc' } });

  describe('GET /coupons/available (public)', () => {
    it('lists only active, current, platform-wide, non-exhausted coupons and refreshes after admin changes', async () => {
      const seller = await sellerClient(t.app, t.prisma);
      await createCoupon(t.prisma, {
        code: 'PUBLIC10',
        description: 'Ten percent off',
        value: 1000,
        maxDiscountPaise: 10_000,
        minOrderPaise: 49_900,
        endsAt: new Date(Date.now() + 5 * DAY),
      });
      await createCoupon(t.prisma, {
        code: 'NOEND',
        type: 'FLAT',
        value: 5_000,
        firstOrderOnly: true,
      });
      await createCoupon(t.prisma, { code: 'SELLERONLY', sellerId: seller.seller.id });
      await createCoupon(t.prisma, { code: 'EXPIREDONE', endsAt: new Date(Date.now() - DAY) });
      await createCoupon(t.prisma, { code: 'UPCOMINGONE', startsAt: new Date(Date.now() + DAY) });
      await createCoupon(t.prisma, { code: 'INACTIVEONE', isActive: false });
      await createCoupon(t.prisma, { code: 'EXHAUSTEDONE', usageLimit: 3, usedCount: 3 });
      await createCoupon(t.prisma, { code: 'NEARLYOUT', usageLimit: 3, usedCount: 2 });

      const res = await t.http().get('/api/v1/coupons/available').expect(200);
      const list = res.body as AvailableCoupon[];
      expect(list.map((c) => c.code).sort()).toEqual(['NEARLYOUT', 'NOEND', 'PUBLIC10']);
      // soonest-ending first
      expect(list[0]!.code).toBe('PUBLIC10');
      expect(list[0]).toEqual({
        code: 'PUBLIC10',
        description: 'Ten percent off',
        type: 'PERCENT',
        value: 1000,
        maxDiscountPaise: 10_000,
        minOrderPaise: 49_900,
        endsAt: expect.any(String),
        firstOrderOnly: false,
        categoryIds: [],
        label: '10% off up to ₹100 on orders of ₹499 or more',
      });
      expect(list.find((c) => c.code === 'NOEND')).toMatchObject({
        type: 'FLAT',
        firstOrderOnly: true,
        endsAt: null,
        label: '₹50 off',
      });

      // cached list is invalidated by an admin mutation
      await admin
        .post('/api/v1/admin/coupons', { code: 'FRESHDEAL', type: 'FREE_SHIPPING', value: 0 })
        .expect(201);
      const after = (await t.http().get('/api/v1/coupons/available').expect(200))
        .body as AvailableCoupon[];
      expect(after.map((c) => c.code)).toContain('FRESHDEAL');
    });
  });

  describe('OpenAPI document', () => {
    it('documents the coupon bodies (dates as strings) without breaking document generation', async () => {
      const doc = SwaggerModule.createDocument(t.app, new DocumentBuilder().build()) as unknown as {
        paths: Record<
          string,
          Record<
            string,
            {
              requestBody?: {
                content: Record<string, { schema: { properties?: Record<string, unknown> } }>;
              };
            }
          >
        >;
      };
      for (const path of ['/api/v1/admin/coupons', '/api/v1/seller/coupons']) {
        const props =
          doc.paths[path]?.post?.requestBody?.content['application/json']?.schema.properties ?? {};
        expect(Object.keys(props)).toEqual(
          expect.arrayContaining(['code', 'type', 'value', 'startsAt', 'endsAt']),
        );
        expect(JSON.stringify(props.startsAt)).toContain('"string"');
      }
      expect(doc.paths['/api/v1/admin/coupons/{id}']?.patch).toBeDefined();
    });
  });

  describe('admin RBAC', () => {
    it('requires a session and the coupons.manage permission', async () => {
      await t.http().get('/api/v1/admin/coupons').expect(401);
      const customer = (await userClient(t.app, t.prisma)).client;
      expect((await customer.get('/api/v1/admin/coupons').expect(403)).body.code).toBe('FORBIDDEN');
      await customer
        .post('/api/v1/admin/coupons', { code: 'HACKER1', type: 'FLAT', value: 100 })
        .expect(403);
      const support = (await userClient(t.app, t.prisma, ['SUPPORT'])).client; // no coupons.manage
      await support.get('/api/v1/admin/coupons').expect(403);
      await support.post('/api/v1/admin/coupons/whatever/deactivate').expect(403);
      const catalog = (await userClient(t.app, t.prisma, ['CATALOG_MANAGER'])).client;
      await catalog.get('/api/v1/admin/coupons').expect(200);
      expect(await t.prisma.coupon.count({ where: { code: 'HACKER1' } })).toBe(0);
    });
  });

  describe('admin create', () => {
    it('creates a coupon, normalises it and writes an audit log', async () => {
      const mobiles = await t.prisma.category.findUniqueOrThrow({ where: { slug: 'mobiles' } });
      const res = await admin
        .post('/api/v1/admin/coupons', {
          code: 'mega20',
          description: '  Mega sale  ',
          type: 'PERCENT',
          value: 2000,
          maxDiscountPaise: 50_000,
          minOrderPaise: 99_900,
          startsAt: new Date(Date.now() - DAY).toISOString(),
          endsAt: new Date(Date.now() + 10 * DAY).toISOString(),
          usageLimit: 1000,
          usagePerUser: 2,
          categoryIds: [mobiles.id, mobiles.id],
        })
        .expect(201);
      const c = res.body as CouponView;
      expect(c).toMatchObject({
        code: 'MEGA20',
        description: 'Mega sale',
        type: 'PERCENT',
        value: 2000,
        maxDiscountPaise: 50_000,
        minOrderPaise: 99_900,
        usageLimit: 1000,
        usagePerUser: 2,
        usedCount: 0,
        redemptionCount: 0,
        firstOrderOnly: false,
        categoryIds: [mobiles.id],
        seller: null,
        isActive: true,
        status: 'ACTIVE',
        label: '20% off up to ₹500 on orders of ₹999 or more',
      });
      const row = await t.prisma.coupon.findUniqueOrThrow({ where: { id: c.id } });
      expect(row.createdById).toBe(adminId);
      const logs = await audits('coupon.create', c.id);
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({ actorId: adminId, entityType: 'Coupon' });
      expect(logs[0]!.after).toMatchObject({ code: 'MEGA20', value: 2000 });
    });

    it('forces value 0 for free-shipping coupons and validates input', async () => {
      const free = await admin
        .post('/api/v1/admin/coupons', {
          code: 'SHIPFREE1',
          type: 'FREE_SHIPPING',
          value: 999,
          maxDiscountPaise: 100,
        })
        .expect(201);
      expect(free.body).toMatchObject({ value: 0, maxDiscountPaise: null, label: 'Free delivery' });

      const bad = async (body: object, path: string) => {
        const res = await admin.post('/api/v1/admin/coupons', body).expect(400);
        expect(res.body.code).toBe('VALIDATION_FAILED');
        expect(res.body.details.map((d: { path: string }) => d.path)).toContain(path);
      };
      await bad({ code: 'a!', type: 'FLAT', value: 100 }, 'code');
      await bad({ code: 'TOOMUCH', type: 'PERCENT', value: 9500 }, 'value');
      await bad({ code: 'ZEROFLAT', type: 'FLAT', value: 0 }, 'value');
      await bad(
        {
          code: 'BADDATES',
          type: 'FLAT',
          value: 100,
          startsAt: new Date(Date.now() + DAY).toISOString(),
          endsAt: new Date().toISOString(),
        },
        'endsAt',
      );
      await bad(
        { code: 'BADCATS', type: 'FLAT', value: 100, categoryIds: ['no-such-category'] },
        'categoryIds',
      );
      await bad({ code: 'BADDATE', type: 'FLAT', value: 100, startsAt: 'not-a-date' }, 'startsAt');
      // regression: out-of-range numbers / dates used to reach PostgreSQL and fail with a 500
      await bad({ code: 'BIGFLAT', type: 'FLAT', value: 3_000_000_000 }, 'value');
      await bad(
        { code: 'BIGLIM', type: 'FLAT', value: 100, usageLimit: 3_000_000_000 },
        'usageLimit',
      );
      await bad(
        { code: 'BIGPER', type: 'FLAT', value: 100, usagePerUser: 3_000_000_000 },
        'usagePerUser',
      );
      await bad(
        { code: 'OLDDATE', type: 'FLAT', value: 100, startsAt: -8_640_000_000_000_000 },
        'startsAt',
      );
      await bad(
        { code: 'FARDATE', type: 'FLAT', value: 100, endsAt: '+275760-09-13T00:00:00Z' },
        'endsAt',
      );
      const patchMe = await createCoupon(t.prisma, { code: 'PATCHBIG', type: 'FLAT', value: 100 });
      const bigPatch = await admin
        .patch(`/api/v1/admin/coupons/${patchMe.id}`, { value: 3_000_000_000 })
        .expect(400);
      expect(bigPatch.body.code).toBe('VALIDATION_FAILED');
      const noSeller = await admin
        .post('/api/v1/admin/coupons', {
          code: 'NOSELLER',
          type: 'FLAT',
          value: 100,
          sellerId: 'no-such-seller',
        })
        .expect(404);
      expect(noSeller.body.code).toBe('NOT_FOUND');
    });

    it('rejects duplicate codes (case-insensitive) with 409', async () => {
      await admin
        .post('/api/v1/admin/coupons', { code: 'DUPE1', type: 'FLAT', value: 100 })
        .expect(201);
      const dup = await admin
        .post('/api/v1/admin/coupons', { code: 'dupe1', type: 'FLAT', value: 200 })
        .expect(409);
      expect(dup.body.code).toBe('COUPON_CODE_TAKEN');
      const race = await Promise.all([
        admin.post('/api/v1/admin/coupons', { code: 'RACE1', type: 'FLAT', value: 100 }),
        admin.post('/api/v1/admin/coupons', { code: 'RACE1', type: 'FLAT', value: 100 }),
      ]);
      expect(race.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await t.prisma.coupon.count({ where: { code: 'RACE1' } })).toBe(1);
    });
  });

  describe('admin list & detail', () => {
    it('paginates, searches and filters by status and scope, with usage counts', async () => {
      const seller = await sellerClient(t.app, t.prisma);
      const used = await createCoupon(t.prisma, {
        code: 'LISTACTIVE',
        description: 'Diwali list special',
      });
      await redeemCoupon(t.prisma, used.id, (await userClient(t.app, t.prisma)).user.id);
      await createCoupon(t.prisma, { code: 'LISTEXPIRED', endsAt: new Date(Date.now() - DAY) });
      await createCoupon(t.prisma, { code: 'LISTUPCOMING', startsAt: new Date(Date.now() + DAY) });
      await createCoupon(t.prisma, { code: 'LISTOFF', isActive: false });
      await createCoupon(t.prisma, { code: 'LISTDONE', usageLimit: 1, usedCount: 1 });
      await createCoupon(t.prisma, { code: 'LISTSELLER', sellerId: seller.seller.id });

      const codes = async (qs: string) =>
        (
          (await admin.get(`/api/v1/admin/coupons?${qs}`).expect(200)).body as Paginated<CouponView>
        ).items.map((c) => c.code);
      expect(await codes('search=list&status=active')).toEqual(
        expect.arrayContaining(['LISTACTIVE', 'LISTSELLER']),
      );
      expect((await codes('search=list&status=active')).sort()).toEqual([
        'LISTACTIVE',
        'LISTSELLER',
      ]);
      expect(await codes('search=list&status=expired')).toEqual(['LISTEXPIRED']);
      expect(await codes('search=list&status=upcoming')).toEqual(['LISTUPCOMING']);
      expect(await codes('search=list&status=inactive')).toEqual(['LISTOFF']);
      expect(await codes('search=list&status=exhausted')).toEqual(['LISTDONE']);
      expect(await codes('search=list&scope=seller')).toEqual(['LISTSELLER']);
      expect(await codes(`sellerId=${seller.seller.id}`)).toEqual(['LISTSELLER']);
      expect((await codes('search=list&scope=platform')).length).toBe(5);
      expect(await codes('search=diwali')).toEqual(['LISTACTIVE']);

      const page = (
        await admin.get('/api/v1/admin/coupons?search=list&page=2&pageSize=4').expect(200)
      ).body as Paginated<CouponView>;
      expect(page).toMatchObject({ page: 2, pageSize: 4, total: 6, totalPages: 2 });
      expect(page.items).toHaveLength(2);

      const all = (await admin.get('/api/v1/admin/coupons?search=LISTACTIVE').expect(200))
        .body as Paginated<CouponView>;
      expect(all.items[0]).toMatchObject({
        code: 'LISTACTIVE',
        usedCount: 1,
        redemptionCount: 1,
        status: 'ACTIVE',
      });
      const sellerRow = (await admin.get('/api/v1/admin/coupons?search=LISTSELLER').expect(200))
        .body.items[0] as CouponView;
      expect(sellerRow.seller).toEqual({
        id: seller.seller.id,
        storeName: seller.seller.storeName,
      });

      await admin.get('/api/v1/admin/coupons?status=bogus').expect(400);
      await admin.get('/api/v1/admin/coupons?pageSize=1000').expect(400);
    });

    it('returns detail with recent redemptions and total discount', async () => {
      const coupon = await createCoupon(t.prisma, { code: 'DETAILED' });
      const u1 = (await userClient(t.app, t.prisma)).user;
      const u2 = (await userClient(t.app, t.prisma)).user;
      const r1 = await redeemCoupon(t.prisma, coupon.id, u1.id, 1_500);
      const r2 = await redeemCoupon(t.prisma, coupon.id, u2.id, 2_500);
      const detail = (await admin.get(`/api/v1/admin/coupons/${coupon.id}`).expect(200))
        .body as AdminCouponDetail;
      expect(detail).toMatchObject({
        code: 'DETAILED',
        usedCount: 2,
        redemptionCount: 2,
        totalDiscountPaise: 4_000,
      });
      expect(detail.recentRedemptions.map((r) => r.orderNumber).sort()).toEqual(
        [r1.order.orderNumber, r2.order.orderNumber].sort(),
      );
      expect(detail.recentRedemptions.find((r) => r.user.id === u2.id)).toMatchObject({
        discountPaise: 2_500,
        user: { email: u2.email, name: u2.name },
      });
      await admin.get('/api/v1/admin/coupons/does-not-exist').expect(404);
    });
  });

  describe('admin update & deactivate', () => {
    it('applies partial updates validated against the merged coupon, with an audit trail', async () => {
      const created = (
        await admin
          .post('/api/v1/admin/coupons', {
            code: 'PATCHME',
            type: 'PERCENT',
            value: 1000,
            startsAt: new Date(Date.now() + DAY).toISOString(),
            endsAt: new Date(Date.now() + 5 * DAY).toISOString(),
          })
          .expect(201)
      ).body as CouponView;

      const upd = await admin
        .patch(`/api/v1/admin/coupons/${created.id}`, { value: 1500, minOrderPaise: 20_000 })
        .expect(200);
      expect(upd.body).toMatchObject({
        code: 'PATCHME',
        value: 1500,
        minOrderPaise: 20_000,
        status: 'UPCOMING',
        startsAt: created.startsAt,
      });

      // endsAt before the stored startsAt is rejected by the full schema
      const bad = await admin
        .patch(`/api/v1/admin/coupons/${created.id}`, { endsAt: new Date().toISOString() })
        .expect(400);
      expect(bad.body.code).toBe('VALIDATION_FAILED');
      // switching to PERCENT-incompatible value
      await admin.patch(`/api/v1/admin/coupons/${created.id}`, { value: 9999 }).expect(400);
      // clearing a nullable field
      const cleared = await admin
        .patch(`/api/v1/admin/coupons/${created.id}`, { startsAt: null })
        .expect(200);
      expect(cleared.body).toMatchObject({ startsAt: null, status: 'ACTIVE' });

      // code can change while unredeemed
      const renamed = await admin
        .patch(`/api/v1/admin/coupons/${created.id}`, { code: 'patched2' })
        .expect(200);
      expect(renamed.body.code).toBe('PATCHED2');
      await admin
        .post('/api/v1/admin/coupons', { code: 'TAKENCODE', type: 'FLAT', value: 100 })
        .expect(201);
      expect(
        (
          await admin
            .patch(`/api/v1/admin/coupons/${created.id}`, { code: 'TAKENCODE' })
            .expect(409)
        ).body.code,
      ).toBe('COUPON_CODE_TAKEN');

      // a PATCH that changes nothing writes nothing (no audit entry)
      await admin.patch(`/api/v1/admin/coupons/${created.id}`, {}).expect(200);
      await admin.patch(`/api/v1/admin/coupons/${created.id}`, { value: 1500 }).expect(200);

      const logs = await audits('coupon.update', created.id);
      expect(logs).toHaveLength(3);
      expect(logs[0]!.before).toMatchObject({ value: 1000 });
      expect(logs[0]!.after).toMatchObject({ value: 1500, minOrderPaise: 20_000 });
      expect(logs[2]!.after).toMatchObject({ code: 'PATCHED2' });
      expect(logs.every((l) => l.actorId === adminId)).toBe(true);
      await admin.patch('/api/v1/admin/coupons/does-not-exist', { value: 100 }).expect(404);
    });

    it('locks the code once redeemed but allows other edits', async () => {
      const coupon = await createCoupon(t.prisma, { code: 'LOCKEDCODE' });
      await redeemCoupon(t.prisma, coupon.id, (await userClient(t.app, t.prisma)).user.id);
      const locked = await admin
        .patch(`/api/v1/admin/coupons/${coupon.id}`, { code: 'NEWCODE1' })
        .expect(409);
      expect(locked.body.code).toBe('COUPON_CODE_LOCKED');
      await admin
        .patch(`/api/v1/admin/coupons/${coupon.id}`, { code: 'lockedcode', usageLimit: 500 })
        .expect(200); // same code is fine
      expect((await t.prisma.coupon.findUniqueOrThrow({ where: { id: coupon.id } })).code).toBe(
        'LOCKEDCODE',
      );
    });

    it('deactivates idempotently with a single audit entry', async () => {
      const coupon = await createCoupon(t.prisma, { code: 'TURNOFF' });
      const res = await admin.post(`/api/v1/admin/coupons/${coupon.id}/deactivate`).expect(200);
      expect(res.body).toMatchObject({ isActive: false, status: 'INACTIVE' });
      await admin.post(`/api/v1/admin/coupons/${coupon.id}/deactivate`).expect(200);
      const logs = await audits('coupon.deactivate', coupon.id);
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({
        actorId: adminId,
        before: { isActive: true },
        after: { isActive: false },
      });
      await admin.post('/api/v1/admin/coupons/does-not-exist/deactivate').expect(404);

      // regression: concurrent deactivations used to write one audit entry per request
      const raced = await createCoupon(t.prisma, { code: 'RACEOFF' });
      const results = await Promise.all(
        Array.from({ length: 5 }, () => admin.post(`/api/v1/admin/coupons/${raced.id}/deactivate`)),
      );
      expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
      expect(results.every((r) => r.body.isActive === false)).toBe(true);
      expect(await audits('coupon.deactivate', raced.id)).toHaveLength(1);
      // re-activation goes through PATCH
      expect(
        (await admin.patch(`/api/v1/admin/coupons/${coupon.id}`, { isActive: true }).expect(200))
          .body.status,
      ).toBe('ACTIVE');
    });
  });

  describe('seller coupons', () => {
    it('requires an approved seller account', async () => {
      const customer = (await userClient(t.app, t.prisma)).client;
      await customer.get('/api/v1/seller/coupons').expect(403);
      const pending = await sellerClient(t.app, t.prisma, { status: 'PENDING_REVIEW' });
      expect((await pending.client.get('/api/v1/seller/coupons').expect(403)).body.code).toBe(
        'SELLER_NOT_APPROVED',
      );
      await pending.client
        .post('/api/v1/seller/coupons', { code: 'PENDING1', type: 'FLAT', value: 100 })
        .expect(403);
      await t.http().get('/api/v1/seller/coupons').expect(401);
    });

    it('creates seller-funded coupons with sellerId forced to the caller', async () => {
      const s1 = await sellerClient(t.app, t.prisma);
      const s2 = await sellerClient(t.app, t.prisma);
      const res = await s1.client
        .post('/api/v1/seller/coupons', {
          code: 'STORE15',
          type: 'PERCENT',
          value: 1500,
          sellerId: s2.seller.id,
        })
        .expect(201);
      expect(res.body).toMatchObject({
        code: 'STORE15',
        seller: { id: s1.seller.id },
        categoryIds: [],
      });
      const row = await t.prisma.coupon.findUniqueOrThrow({ where: { code: 'STORE15' } });
      expect(row.sellerId).toBe(s1.seller.id);
      expect(row.createdById).toBe(s1.user.id);
      const logs = await audits('coupon.create', row.id);
      expect(logs[0]).toMatchObject({ actorId: s1.user.id });

      const free = await s1.client
        .post('/api/v1/seller/coupons', { code: 'STOREFREE', type: 'FREE_SHIPPING', value: 0 })
        .expect(400);
      expect(free.body.details[0].path).toBe('type');
      expect(
        (
          await s1.client
            .post('/api/v1/seller/coupons', { code: 'store15', type: 'FLAT', value: 100 })
            .expect(409)
        ).body.code,
      ).toBe('COUPON_CODE_TAKEN');
    });

    it("scopes list, detail, update and deactivate to the caller's own coupons", async () => {
      const s1 = await sellerClient(t.app, t.prisma);
      const s2 = await sellerClient(t.app, t.prisma);
      const mine = (
        await s1.client
          .post('/api/v1/seller/coupons', {
            code: 'MINEONLY',
            type: 'FLAT',
            value: 10_000,
            minOrderPaise: 50_000,
          })
          .expect(201)
      ).body as CouponView;
      const theirs = (
        await s2.client
          .post('/api/v1/seller/coupons', { code: 'THEIRSONLY', type: 'FLAT', value: 5_000 })
          .expect(201)
      ).body as CouponView;
      await createCoupon(t.prisma, { code: 'PLATFORMX' });

      const list = (await s1.client.get('/api/v1/seller/coupons').expect(200))
        .body as Paginated<CouponView>;
      expect(list.items.map((c) => c.code)).toEqual(['MINEONLY']);
      // admin-only filters are ignored for sellers
      const sneaky = (
        await s1.client
          .get(`/api/v1/seller/coupons?sellerId=${s2.seller.id}&scope=platform`)
          .expect(200)
      ).body as Paginated<CouponView>;
      expect(sneaky.items.map((c) => c.code)).toEqual(['MINEONLY']);
      expect(
        (await s1.client.get('/api/v1/seller/coupons?status=active').expect(200)).body.total,
      ).toBe(1);

      const detail = await s1.client.get(`/api/v1/seller/coupons/${mine.id}`).expect(200);
      expect(detail.body).toMatchObject({ code: 'MINEONLY', totalDiscountPaise: 0 });
      expect(detail.body.recentRedemptions).toBeUndefined();
      await s1.client.get(`/api/v1/seller/coupons/${theirs.id}`).expect(404);
      await s1.client.patch(`/api/v1/seller/coupons/${theirs.id}`, { value: 1 }).expect(404);
      await s1.client.post(`/api/v1/seller/coupons/${theirs.id}/deactivate`).expect(404);
      expect(await t.prisma.coupon.findUniqueOrThrow({ where: { id: theirs.id } })).toMatchObject({
        value: 5_000,
        isActive: true,
      });

      const upd = await s1.client
        .patch(`/api/v1/seller/coupons/${mine.id}`, { value: 12_000, sellerId: s2.seller.id })
        .expect(200);
      expect(upd.body).toMatchObject({ value: 12_000, seller: { id: s1.seller.id } });
      const off = await s1.client.post(`/api/v1/seller/coupons/${mine.id}/deactivate`).expect(200);
      expect(off.body.status).toBe('INACTIVE');
      expect(await audits('coupon.update', mine.id)).toHaveLength(1);
      expect((await audits('coupon.deactivate', mine.id))[0]).toMatchObject({
        actorId: s1.user.id,
      });

      // admins see seller coupons too
      expect(
        (await admin.get(`/api/v1/admin/coupons/${theirs.id}`).expect(200)).body.seller.id,
      ).toBe(s2.seller.id);
    });
  });
});
