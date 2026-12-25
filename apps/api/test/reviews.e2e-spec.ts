import { ReviewsModule } from '../src/modules/reviews/reviews.module.js';
import { helpfulVotesKey } from '../src/modules/reviews/review-rules.js';
import { actor, auditRows, createOrderWithItems, customRole, type Actor } from './helpers/admin-fixtures.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createProduct, createSeller } from './helpers/factories.js';

type Fixture = Awaited<ReturnType<typeof createProduct>>;

describe('Reviews: eligibility, one-per-user, helpful votes, moderation & ratings (e2e)', () => {
  let t: TestApp;
  let moderator: Actor; // CATALOG_MANAGER holds reviews.moderate
  let noPerm: Actor; // custom role without reviews.moderate
  let asha: Actor; // delivered buyer of P1 and P2
  let ravi: Actor; // delivered buyer of P1
  let neha: Actor; // order of P1 only shipped (not delivered)
  let voter: Actor;
  let sellerId: string;
  let p1: Fixture;
  let p2: Fixture;
  let p3: Fixture; // same seller, nobody bought it

  const spec = (f: Fixture) => ({ product: f.product, variant: f.variants[0]! });

  beforeAll(async () => {
    t = await createTestApp({ features: [ReviewsModule] });
    await t.reset();
    moderator = await actor(t.app, t.prisma, ['CATALOG_MANAGER'], 'Mod Erator');
    await customRole(t.prisma, 'SUPPORT_LITE', ['support.manage']);
    noPerm = await actor(t.app, t.prisma, ['SUPPORT_LITE']);
    asha = await actor(t.app, t.prisma, ['CUSTOMER'], 'Asha Rani Verma');
    ravi = await actor(t.app, t.prisma, ['CUSTOMER'], 'Ravi');
    neha = await actor(t.app, t.prisma, ['CUSTOMER'], 'Neha Kapoor');
    voter = await actor(t.app, t.prisma, ['CUSTOMER'], 'Voter One');

    sellerId = (await createSeller(t.prisma)).seller.id;
    p1 = await createProduct(t.prisma, sellerId, { title: 'Phone One' });
    p2 = await createProduct(t.prisma, sellerId, { title: 'Phone Two' });
    p3 = await createProduct(t.prisma, sellerId, { title: 'Phone Three' });

    await createOrderWithItems(t.prisma, { userId: asha.user.id, status: 'DELIVERED', items: [spec(p1), spec(p2)] });
    await createOrderWithItems(t.prisma, { userId: ravi.user.id, status: 'DELIVERED', items: [{ ...spec(p1), status: 'RETURN_REQUESTED' }] });
    await createOrderWithItems(t.prisma, { userId: neha.user.id, status: 'SHIPPED', items: [spec(p1)] });
  });
  afterAll(async () => t.close());

  const ratings = async () => ({
    p1: await t.prisma.product.findUniqueOrThrow({ where: { id: p1.product.id }, select: { ratingAvg: true, ratingCount: true } }),
    p2: await t.prisma.product.findUniqueOrThrow({ where: { id: p2.product.id }, select: { ratingAvg: true, ratingCount: true } }),
    seller: (await t.prisma.seller.findUniqueOrThrow({ where: { id: sellerId }, select: { ratingAvg: true } })).ratingAvg,
  });

  const ids: Record<string, string> = {};

  describe('RBAC', () => {
    it('denies admin review endpoints to anonymous (401), customers and roles lacking reviews.moderate (403)', async () => {
      await t.http().get('/api/v1/admin/reviews').expect(401);
      for (const c of [asha.client, noPerm.client]) {
        expect((await c.get('/api/v1/admin/reviews').expect(403)).body.code).toBe('FORBIDDEN');
        await c.post('/api/v1/admin/reviews/cxxxxxxxxxxxxxxxxxxxxxxxx/approve').expect(403);
        await c.post('/api/v1/admin/reviews/cxxxxxxxxxxxxxxxxxxxxxxxx/reject', { reason: 'spam spam' }).expect(403);
      }
      await t.http().post(`/api/v1/products/${p1.product.id}/reviews`).send({ rating: 5 }).expect(401);
      await t.http().get('/api/v1/me/reviews').expect(401);
    });
  });

  describe('submission', () => {
    it('only delivered (or after-sales) buyers may review; others get 403 REVIEW_NOT_ELIGIBLE', async () => {
      expect((await neha.client.post(`/api/v1/products/${p1.product.id}/reviews`, { rating: 4 }).expect(403)).body.code).toBe('REVIEW_NOT_ELIGIBLE');
      expect((await voter.client.post(`/api/v1/products/${p1.product.id}/reviews`, { rating: 4 }).expect(403)).body.code).toBe('REVIEW_NOT_ELIGIBLE');
      await asha.client.post(`/api/v1/products/cxxxxxxxxxxxxxxxxxxxxxxxx/reviews`, { rating: 4 }).expect(404);
      await asha.client.post(`/api/v1/products/${p1.product.id}/reviews`, { rating: 6 }).expect(400);
    });

    it('creates a PENDING verified review linked to the delivered order item', async () => {
      const res = await asha.client
        .post(`/api/v1/products/${p1.product.id}/reviews`, { rating: 5, title: 'Superb', body: 'Battery lasts two days.', images: ['https://cdn.test/r1.webp'] })
        .expect(201);
      expect(res.body).toMatchObject({
        productId: p1.product.id,
        status: 'PENDING',
        rating: 5,
        title: 'Superb',
        author: 'Asha V.',
        verifiedPurchase: true,
        helpfulCount: 0,
        rejectionReason: null,
        images: ['https://cdn.test/r1.webp'],
        product: { id: p1.product.id, title: 'Phone One' },
      });
      ids.ashaP1 = res.body.id;
      const row = await t.prisma.review.findUniqueOrThrow({ where: { id: ids.ashaP1 } });
      expect(row.orderItemId).not.toBeNull();

      // RETURN_REQUESTED counts as delivered
      ids.raviP1 = (await ravi.client.post(`/api/v1/products/${p1.product.id}/reviews`, { rating: 2 }).expect(201)).body.id;
      ids.ashaP2 = (await asha.client.post(`/api/v1/products/${p2.product.id}/reviews`, { rating: 4 }).expect(201)).body.id;
    });

    it('one review per product per user (409 REVIEW_EXISTS with the existing id)', async () => {
      const res = await asha.client.post(`/api/v1/products/${p1.product.id}/reviews`, { rating: 1 }).expect(409);
      expect(res.body.code).toBe('REVIEW_EXISTS');
      expect(JSON.stringify(res.body)).toContain(ids.ashaP1);
    });

    it('pending reviews are not public and ratings stay untouched', async () => {
      const res = await t.http().get(`/api/v1/products/${p1.product.id}/reviews`).expect(200);
      expect(res.body).toMatchObject({ items: [], total: 0, summary: { ratingAvg: 0, ratingCount: 0 } });
      expect((await ratings()).p1).toEqual({ ratingAvg: 0, ratingCount: 0 });
    });

    it('GET /me/reviews lists only my reviews with status', async () => {
      const res = await asha.client.get('/api/v1/me/reviews').expect(200);
      expect(res.body.total).toBe(2);
      expect(res.body.items.map((r: { id: string }) => r.id).sort()).toEqual([ids.ashaP1, ids.ashaP2].sort());
      expect(res.body.items.every((r: { status: string }) => r.status === 'PENDING')).toBe(true);
    });
  });

  describe('moderation recomputes ratings', () => {
    it('admin queue filters by status', async () => {
      const res = await moderator.client.get('/api/v1/admin/reviews?status=PENDING').expect(200);
      expect(res.body.total).toBe(3);
      expect(res.body.items[0]).toMatchObject({ status: 'PENDING', user: { id: expect.any(String) }, product: { sellerId } });
    });

    it('approve → product and seller ratings recomputed in the same transaction; audited; author notified', async () => {
      const res = await moderator.client.post(`/api/v1/admin/reviews/${ids.ashaP1}/approve`).expect(200);
      expect(res.body).toMatchObject({ status: 'APPROVED', moderatedBy: { id: moderator.user.id, name: 'Mod Erator' } });
      await moderator.client.post(`/api/v1/admin/reviews/${ids.raviP1}/approve`).expect(200);
      await moderator.client.post(`/api/v1/admin/reviews/${ids.ashaP2}/approve`).expect(200);
      expect(await ratings()).toEqual({ p1: { ratingAvg: 3.5, ratingCount: 2 }, p2: { ratingAvg: 4, ratingCount: 1 }, seller: 11 / 3 });

      expect((await moderator.client.post(`/api/v1/admin/reviews/${ids.ashaP1}/approve`).expect(409)).body.code).toBe('INVALID_REVIEW_STATUS');
      const audit = await auditRows(t.prisma, 'review.approve', ids.ashaP1);
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({ actorId: moderator.user.id, entityType: 'Review' });
      expect(await t.prisma.notification.count({ where: { userId: asha.user.id, title: 'Your review is live' } })).toBe(2);
    });

    it('public listing shows approved reviews with summary, sort and rating filter; author is first name + last initial', async () => {
      const res = await t.http().get(`/api/v1/products/${p1.product.id}/reviews?sort=rating_high`).expect(200);
      expect(res.body.summary).toEqual({ ratingAvg: 3.5, ratingCount: 2, breakdown: { '1': 0, '2': 1, '3': 0, '4': 0, '5': 1 } });
      expect(res.body.items.map((r: { rating: number }) => r.rating)).toEqual([5, 2]);
      expect(res.body.items[0]).toEqual({
        id: ids.ashaP1,
        rating: 5,
        title: 'Superb',
        body: 'Battery lasts two days.',
        images: ['https://cdn.test/r1.webp'],
        author: 'Asha V.',
        verifiedPurchase: true,
        helpfulCount: 0,
        createdAt: expect.any(String),
      });
      expect(res.body.items[1].author).toBe('Ravi');
      expect((await t.http().get(`/api/v1/products/${p1.product.id}/reviews?sort=rating_low`).expect(200)).body.items[0].rating).toBe(2);
      const filtered = await t.http().get(`/api/v1/products/${p1.product.id}/reviews?rating=2`).expect(200);
      expect(filtered.body.total).toBe(1);
      expect(filtered.body.summary.ratingCount).toBe(2); // summary ignores the filter
      await t.http().get(`/api/v1/products/${p1.product.id}/reviews?sort=bogus`).expect(400);
    });

    it('reject (reason required) removes it from ratings and is audited', async () => {
      await moderator.client.post(`/api/v1/admin/reviews/${ids.raviP1}/reject`, {}).expect(400);
      const res = await moderator.client.post(`/api/v1/admin/reviews/${ids.raviP1}/reject`, { reason: 'Contains abusive language' }).expect(200);
      expect(res.body).toMatchObject({ status: 'REJECTED', rejectionReason: 'Contains abusive language' });
      expect(await ratings()).toEqual({ p1: { ratingAvg: 5, ratingCount: 1 }, p2: { ratingAvg: 4, ratingCount: 1 }, seller: 4.5 });
      expect((await auditRows(t.prisma, 'review.reject', ids.raviP1))[0]).toMatchObject({ actorId: moderator.user.id });
      const mine = (await ravi.client.get('/api/v1/me/reviews').expect(200)).body.items[0];
      expect(mine).toMatchObject({ status: 'REJECTED', rejectionReason: 'Contains abusive language' });
    });

    it('PATCH by the author resets to PENDING (and recomputes when it was approved); others get 404', async () => {
      await ravi.client.patch(`/api/v1/reviews/${ids.ashaP2}`, { rating: 1 }).expect(404);
      await asha.client.patch(`/api/v1/reviews/${ids.ashaP2}`, {}).expect(400);
      const res = await asha.client.patch(`/api/v1/reviews/${ids.ashaP2}`, { rating: 3, body: 'Updated after a month' }).expect(200);
      expect(res.body).toMatchObject({ status: 'PENDING', rating: 3, body: 'Updated after a month' });
      expect(await ratings()).toEqual({ p1: { ratingAvg: 5, ratingCount: 1 }, p2: { ratingAvg: 0, ratingCount: 0 }, seller: 5 });

      const fixed = await ravi.client.patch(`/api/v1/reviews/${ids.raviP1}`, { body: 'Edited politely' }).expect(200);
      expect(fixed.body).toMatchObject({ status: 'PENDING', rejectionReason: null, rating: 2 });
    });
  });

  describe('helpful votes', () => {
    it('counts one vote per user (Redis set), refuses own review and non-approved reviews', async () => {
      const first = await voter.client.post(`/api/v1/reviews/${ids.ashaP1}/helpful`).expect(200);
      expect(first.body).toEqual({ helpfulCount: 1, counted: true });
      const again = await voter.client.post(`/api/v1/reviews/${ids.ashaP1}/helpful`).expect(200);
      expect(again.body).toEqual({ helpfulCount: 1, counted: false });
      await ravi.client.post(`/api/v1/reviews/${ids.ashaP1}/helpful`).expect(200);
      expect((await t.prisma.review.findUniqueOrThrow({ where: { id: ids.ashaP1 } })).helpfulCount).toBe(2);
      expect(await t.redis.client.scard(helpfulVotesKey(ids.ashaP1))).toBe(2);

      expect((await asha.client.post(`/api/v1/reviews/${ids.ashaP1}/helpful`).expect(400)).body.code).toBe('CANNOT_VOTE_OWN_REVIEW');
      await voter.client.post(`/api/v1/reviews/${ids.ashaP2}/helpful`).expect(404); // pending
      await t.http().post(`/api/v1/reviews/${ids.ashaP1}/helpful`).expect(401);

      const helpfulSorted = await t.http().get(`/api/v1/products/${p1.product.id}/reviews?sort=helpful`).expect(200);
      expect(helpfulSorted.body.items[0]).toMatchObject({ id: ids.ashaP1, helpfulCount: 2 });
    });
  });

  describe('deletion', () => {
    it('only the author can delete; deleting an approved review recomputes ratings and clears votes', async () => {
      await ravi.client.delete(`/api/v1/reviews/${ids.ashaP1}`).expect(404);
      await asha.client.delete(`/api/v1/reviews/${ids.ashaP1}`).expect(204);
      expect(await t.prisma.review.findUnique({ where: { id: ids.ashaP1 } })).toBeNull();
      expect(await ratings()).toEqual({ p1: { ratingAvg: 0, ratingCount: 0 }, p2: { ratingAvg: 0, ratingCount: 0 }, seller: null });
      expect(await t.redis.client.exists(helpfulVotesKey(ids.ashaP1))).toBe(0);
      await asha.client.delete(`/api/v1/reviews/${ids.ashaP1}`).expect(404);

      // after deleting, the buyer may review again
      await asha.client.post(`/api/v1/products/${p1.product.id}/reviews`, { rating: 4 }).expect(201);
    });

    it('products that are not public return 404 for the listing', async () => {
      await t.prisma.product.update({ where: { id: p3.product.id }, data: { status: 'ARCHIVED' } });
      await t.http().get(`/api/v1/products/${p3.product.id}/reviews`).expect(404);
    });

  });
});
