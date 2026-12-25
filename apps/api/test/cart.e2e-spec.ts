import { DEFAULT_SETTINGS, LIMITS, priceOrder, type CartView } from '@rshub/shared';
import { CartModule } from '../src/modules/cart/cart.module.js';
import { CookieClient, parseCookies, type BearerClient } from './helpers/clients.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createCoupon, createOrder, redeemCoupon, setStock } from './helpers/cart-fixtures.js';
import { createProduct, createSeller, TEST_PASSWORD, userClient } from './helpers/factories.js';

describe('Cart (e2e)', () => {
  let t: TestApp;
  let sellerId: string;
  let otherSellerId: string;

  beforeAll(async () => {
    t = await createTestApp({ features: [CartModule] });
    await t.reset();
    sellerId = (await createSeller(t.prisma)).seller.id;
    otherSellerId = (await createSeller(t.prisma, { state: 'KA' })).seller.id;
  });
  afterAll(async () => t.close());

  async function shopper(): Promise<BearerClient> {
    return (await userClient(t.app, t.prisma)).client;
  }

  describe('auth & empty cart', () => {
    it('requires a session', async () => {
      const res = await t.http().get('/api/v1/cart').expect(401);
      expect(res.body.code).toBe('UNAUTHENTICATED');
      await t.http().post('/api/v1/cart/items').send({ variantId: 'x', quantity: 1 }).expect(401);
    });

    it('creates the cart lazily and returns an empty CartView', async () => {
      const c = await shopper();
      const res = await c.get('/api/v1/cart').expect(200);
      const view = res.body as CartView;
      expect(view.id).toBeTruthy();
      expect(view.items).toEqual([]);
      expect(view.coupon).toBeNull();
      expect(view.warnings).toEqual([]);
      expect(view.summary).toMatchObject({
        itemCount: 0,
        itemsTotalPaise: 0,
        shippingPaise: 0,
        totalPaise: 0,
      });
      expect(await t.prisma.cart.count({ where: { userId: c.userId } })).toBe(1);
      // second read reuses the same row
      expect((await c.get('/api/v1/cart').expect(200)).body.id).toBe(view.id);
      expect((await c.get('/api/v1/cart/count').expect(200)).body).toEqual({ count: 0 });
    });
  });

  describe('POST /cart/items', () => {
    it('adds, increments and returns a full CartView', async () => {
      const c = await shopper();
      const { product, variants } = await createProduct(t.prisma, sellerId, {
        pricePaise: 20_000,
        mrpPaise: 25_000,
        stock: 50,
      });
      const v = variants[0]!;
      const first = await c
        .post('/api/v1/cart/items', { variantId: v.id, quantity: 2 })
        .expect(200);
      const view = first.body as CartView;
      expect(view.items).toHaveLength(1);
      expect(view.items[0]).toMatchObject({
        variantId: v.id,
        productId: product.id,
        slug: product.slug,
        title: product.title,
        quantity: 2,
        unitPricePaise: 20_000,
        unitMrpPaise: 25_000,
        lineTotalPaise: 40_000,
        inStock: true,
        availableQty: LIMITS.maxQtyPerLine,
        isCodAvailable: true,
      });
      expect(view.items[0]!.id).toBeTruthy();
      expect(view.items[0]!.sellerName).toMatch(/^Store /);
      expect(view.summary).toMatchObject({
        itemCount: 2,
        itemsTotalPaise: 40_000,
        itemsMrpPaise: 50_000,
        productDiscountPaise: 10_000,
      });

      const second = await c.post('/api/v1/cart/items', { variantId: v.id }).expect(200); // quantity defaults to 1
      expect(second.body.items[0].quantity).toBe(3);
      expect(await t.prisma.cartItem.count({ where: { cart: { userId: c.userId } } })).toBe(1);
      expect((await c.get('/api/v1/cart/count').expect(200)).body).toEqual({ count: 3 });
    });

    it('caps at the per-line maximum and at current stock, with a warning', async () => {
      const c = await shopper();
      const plenty = (await createProduct(t.prisma, sellerId, { stock: 100 })).variants[0]!;
      await c.post('/api/v1/cart/items', { variantId: plenty.id, quantity: 8 }).expect(200);
      const capped = await c
        .post('/api/v1/cart/items', { variantId: plenty.id, quantity: 5 })
        .expect(200);
      expect(capped.body.items[0].quantity).toBe(LIMITS.maxQtyPerLine);
      expect(capped.body.warnings).toEqual(
        expect.arrayContaining([expect.stringMatching(/up to 10 units/)]),
      );

      const scarce = (await createProduct(t.prisma, sellerId, { stock: 3 })).variants[0]!;
      const low = await c
        .post('/api/v1/cart/items', { variantId: scarce.id, quantity: 5 })
        .expect(200);
      const line = (low.body as CartView).items.find((i) => i.variantId === scarce.id)!;
      expect(line).toMatchObject({ quantity: 3, availableQty: 3, inStock: true });
      expect(low.body.warnings).toEqual(
        expect.arrayContaining([expect.stringMatching(/Only 3 unit\(s\)/)]),
      );
    });

    it('rejects unknown, inactive and non-public variants with 404 and zero stock with 409', async () => {
      const c = await shopper();
      expect(
        (
          await c
            .post('/api/v1/cart/items', { variantId: 'does-not-exist', quantity: 1 })
            .expect(404)
        ).body.code,
      ).toBe('NOT_FOUND');

      const inactive = (await createProduct(t.prisma, sellerId)).variants[0]!;
      await t.prisma.productVariant.update({
        where: { id: inactive.id },
        data: { isActive: false },
      });
      await c.post('/api/v1/cart/items', { variantId: inactive.id, quantity: 1 }).expect(404);

      const draft = await createProduct(t.prisma, sellerId);
      await t.prisma.product.update({ where: { id: draft.product.id }, data: { status: 'DRAFT' } });
      await c
        .post('/api/v1/cart/items', { variantId: draft.variants[0]!.id, quantity: 1 })
        .expect(404);

      const pending = await createSeller(t.prisma, { status: 'PENDING_REVIEW' });
      const unapproved = (await createProduct(t.prisma, pending.seller.id)).variants[0]!;
      await c.post('/api/v1/cart/items', { variantId: unapproved.id, quantity: 1 }).expect(404);

      const empty = (await createProduct(t.prisma, sellerId, { stock: 0 })).variants[0]!;
      const oos = await c
        .post('/api/v1/cart/items', { variantId: empty.id, quantity: 1 })
        .expect(409);
      expect(oos.body.code).toBe('OUT_OF_STOCK');

      expect(
        (await c.post('/api/v1/cart/items', { variantId: empty.id, quantity: 0 }).expect(400)).body
          .code,
      ).toBe('VALIDATION_FAILED');
      await c.post('/api/v1/cart/items', { variantId: empty.id, quantity: 11 }).expect(400);
      await c.post('/api/v1/cart/items', { quantity: 1 }).expect(400);
      expect(await t.prisma.cartItem.count({ where: { cart: { userId: c.userId } } })).toBe(0);
    });

    it('concurrent adds of the same variant never create duplicate lines', async () => {
      const c = await shopper();
      const v = (await createProduct(t.prisma, sellerId, { stock: 50 })).variants[0]!;
      const results = await Promise.all(
        Array.from({ length: 6 }, () =>
          c.post('/api/v1/cart/items', { variantId: v.id, quantity: 1 }),
        ),
      );
      expect(results.map((r) => r.status)).toEqual(Array(6).fill(200));
      const rows = await t.prisma.cartItem.findMany({ where: { cart: { userId: c.userId } } });
      expect(rows).toHaveLength(1);
      expect(rows[0]!.quantity).toBe(6);
      expect(await t.prisma.cart.count({ where: { userId: c.userId } })).toBe(1);
    });

    it(`limits the cart to ${LIMITS.maxCartLines} distinct lines`, async () => {
      const c = await shopper();
      const { variants } = await createProduct(t.prisma, sellerId, {
        variants: LIMITS.maxCartLines + 1,
        stock: 5,
      });
      const cartId = (await c.get('/api/v1/cart').expect(200)).body.id as string;
      await t.prisma.cartItem.createMany({
        data: variants
          .slice(0, LIMITS.maxCartLines)
          .map((v) => ({ cartId, variantId: v.id, quantity: 1 })),
      });
      const full = await c
        .post('/api/v1/cart/items', { variantId: variants[LIMITS.maxCartLines]!.id, quantity: 1 })
        .expect(422);
      expect(full.body.code).toBe('CART_LIMIT_REACHED');
      // incrementing an existing line is still allowed
      const inc = await c
        .post('/api/v1/cart/items', { variantId: variants[0]!.id, quantity: 1 })
        .expect(200);
      expect((inc.body as CartView).items).toHaveLength(LIMITS.maxCartLines);
    });

    it('enforces CSRF for cookie sessions', async () => {
      const { user } = await userClient(t.app, t.prisma);
      const login = await t
        .http()
        .post('/api/v1/auth/login')
        .send({ identifier: user.email, password: TEST_PASSWORD })
        .expect(200);
      const { cookies, values } = parseCookies(login.headers['set-cookie'] as unknown as string[]);
      const web = new CookieClient(t.app, cookies, values.rshub_csrf!);
      const v = (await createProduct(t.prisma, sellerId)).variants[0]!;
      expect(
        (
          await web
            .post('/api/v1/cart/items', { variantId: v.id, quantity: 1 }, { csrf: false })
            .expect(403)
        ).body.code,
      ).toBe('CSRF_FAILED');
      await web.post('/api/v1/cart/items', { variantId: v.id, quantity: 1 }).expect(200);
    });
  });

  describe('PATCH / DELETE lines and ownership', () => {
    it("updates quantity (capped at stock), and hides other users' lines behind 404", async () => {
      const a = await shopper();
      const b = await shopper();
      const v = (await createProduct(t.prisma, sellerId, { stock: 4 })).variants[0]!;
      const added = await a
        .post('/api/v1/cart/items', { variantId: v.id, quantity: 1 })
        .expect(200);
      const lineId = added.body.items[0].id as string;

      const upd = await a.patch(`/api/v1/cart/items/${lineId}`, { quantity: 3 }).expect(200);
      expect(upd.body.items[0].quantity).toBe(3);
      const capped = await a.patch(`/api/v1/cart/items/${lineId}`, { quantity: 9 }).expect(200);
      expect(capped.body.items[0].quantity).toBe(4);
      expect(capped.body.warnings).toEqual(
        expect.arrayContaining([expect.stringMatching(/Only 4 unit\(s\)/)]),
      );
      await a.patch(`/api/v1/cart/items/${lineId}`, { quantity: 0 }).expect(400);

      expect(
        (await b.patch(`/api/v1/cart/items/${lineId}`, { quantity: 1 }).expect(404)).body.code,
      ).toBe('NOT_FOUND');
      await b.delete(`/api/v1/cart/items/${lineId}`).expect(404);
      expect(await t.prisma.cartItem.findUnique({ where: { id: lineId } })).toMatchObject({
        quantity: 4,
      });

      const removed = await a.delete(`/api/v1/cart/items/${lineId}`).expect(200);
      expect(removed.body.items).toEqual([]);
      await a.delete(`/api/v1/cart/items/${lineId}`).expect(404);
    });

    it('rejects quantity changes on lines that became unavailable', async () => {
      const c = await shopper();
      const { product, variants } = await createProduct(t.prisma, sellerId, { stock: 5 });
      const lineId = (
        await c.post('/api/v1/cart/items', { variantId: variants[0]!.id, quantity: 1 }).expect(200)
      ).body.items[0].id;
      await setStock(t.prisma, variants[0]!.id, 0);
      expect(
        (await c.patch(`/api/v1/cart/items/${lineId}`, { quantity: 2 }).expect(409)).body.code,
      ).toBe('OUT_OF_STOCK');
      await setStock(t.prisma, variants[0]!.id, 5);
      await t.prisma.product.update({ where: { id: product.id }, data: { status: 'ARCHIVED' } });
      expect(
        (await c.patch(`/api/v1/cart/items/${lineId}`, { quantity: 2 }).expect(409)).body.code,
      ).toBe('ITEM_UNAVAILABLE');
    });
  });

  describe('live pricing of stored lines', () => {
    it('flags unavailable lines, excludes them from the summary and reports reduced quantities', async () => {
      const c = await shopper();
      const ok = (
        await createProduct(t.prisma, sellerId, { pricePaise: 30_000, mrpPaise: 30_000, stock: 10 })
      ).variants[0]!;
      const willSellOut = (
        await createProduct(t.prisma, sellerId, { pricePaise: 10_000, stock: 10 })
      ).variants[0]!;
      const willHide = await createProduct(t.prisma, sellerId, { pricePaise: 12_000, stock: 10 });
      const willShrink = (
        await createProduct(t.prisma, sellerId, { pricePaise: 5_000, mrpPaise: 5_000, stock: 10 })
      ).variants[0]!;
      for (const [variantId, quantity] of [
        [ok.id, 1],
        [willSellOut.id, 2],
        [willHide.variants[0]!.id, 1],
        [willShrink.id, 5],
      ] as const) {
        await c.post('/api/v1/cart/items', { variantId, quantity }).expect(200);
      }
      await setStock(t.prisma, willSellOut.id, 0);
      await t.prisma.product.update({
        where: { id: willHide.product.id },
        data: { status: 'ARCHIVED' },
      });
      await setStock(t.prisma, willShrink.id, 2);

      const view = (await c.get('/api/v1/cart').expect(200)).body as CartView;
      expect(view.items).toHaveLength(4);
      const by = (id: string) => view.items.find((i) => i.variantId === id)!;
      expect(by(willSellOut.id)).toMatchObject({ inStock: false, availableQty: 0, quantity: 2 });
      expect(by(willHide.variants[0]!.id)).toMatchObject({
        inStock: false,
        availableQty: 0,
        quantity: 1,
      });
      expect(by(willShrink.id)).toMatchObject({
        inStock: true,
        quantity: 2,
        availableQty: 2,
        lineTotalPaise: 10_000,
      });
      expect(view.summary.itemsTotalPaise).toBe(30_000 + 10_000);
      expect(view.summary.itemCount).toBe(3);
      expect(view.items.filter((i) => i.inStock).reduce((s, i) => s + i.lineTotalPaise, 0)).toBe(
        view.summary.itemsTotalPaise,
      );
      expect(view.warnings).toHaveLength(3);
      expect(view.warnings.join(' ')).toMatch(/currently unavailable/);
      expect(view.warnings.join(' ')).toMatch(/Only 2 unit\(s\)/);
      // newest line first
      expect(view.items[0]!.variantId).toBe(willShrink.id);
    });

    it('CartView totals reconcile exactly with the shared priceOrder engine', async () => {
      const c = await shopper();
      const a = await createProduct(t.prisma, sellerId, {
        pricePaise: 123_456,
        mrpPaise: 150_000,
        stock: 10,
        categorySlug: 'laptops',
      });
      const b = await createProduct(t.prisma, otherSellerId, {
        pricePaise: 49_999,
        mrpPaise: 59_999,
        stock: 10,
        categorySlug: 'books',
        isCodAvailable: false,
      });
      const coupon = await createCoupon(t.prisma, {
        code: 'RECON12',
        type: 'PERCENT',
        value: 1234,
        maxDiscountPaise: 25_000,
      });
      await c.post('/api/v1/cart/items', { variantId: a.variants[0]!.id, quantity: 2 }).expect(200);
      await c.post('/api/v1/cart/items', { variantId: b.variants[0]!.id, quantity: 3 }).expect(200);
      const view = (await c.post('/api/v1/cart/coupon', { code: 'recon12' }).expect(200))
        .body as CartView;

      const catPath = async (slug: string) =>
        (await t.prisma.category.findUniqueOrThrow({ where: { slug } })).path!.split('/');
      const expected = priceOrder({
        lines: [
          // pricing keeps cart order (newest first)
          {
            key: b.variants[0]!.id,
            unitPricePaise: 49_999,
            unitMrpPaise: 59_999,
            quantity: 3,
            gstRateBps: b.product.gstRateBps,
            sellerId: otherSellerId,
            sellerStateCode: 'KA',
            categoryPath: await catPath('books'),
            isCodAvailable: false,
          },
          {
            key: a.variants[0]!.id,
            unitPricePaise: 123_456,
            unitMrpPaise: 150_000,
            quantity: 2,
            gstRateBps: a.product.gstRateBps,
            sellerId,
            sellerStateCode: 'MH',
            categoryPath: await catPath('laptops'),
            isCodAvailable: true,
          },
        ],
        settings: {
          freeShippingThresholdPaise: DEFAULT_SETTINGS['shipping.freeThresholdPaise'],
          shippingFeePaise: DEFAULT_SETTINGS['shipping.feePaise'],
          codFeePaise: DEFAULT_SETTINGS['payment.codFeePaise'],
          codEnabled: DEFAULT_SETTINGS['payment.codEnabled'],
          codMaxOrderPaise: DEFAULT_SETTINGS['payment.codMaxOrderPaise'],
        },
        coupon: { ...coupon, startsAt: coupon.startsAt, endsAt: coupon.endsAt },
        userCouponRedemptions: 0,
        isFirstOrder: true,
      });
      expect(view.summary).toEqual(expected.summary);
      expect(view.summary.couponDiscountPaise).toBe(25_000);
      expect(view.coupon).toEqual({
        code: 'RECON12',
        applied: true,
        discountPaise: 25_000,
        message: 'Coupon applied: you save ₹250.',
      });
      expect(view.items.reduce((s, i) => s + i.lineTotalPaise, 0)).toBe(
        view.summary.itemsTotalPaise,
      );
      expect(view.summary.totalPaise).toBe(
        view.summary.itemsTotalPaise -
          view.summary.couponDiscountPaise +
          view.summary.shippingPaise +
          view.summary.codFeePaise,
      );
    });
  });

  describe('DELETE /cart and merge', () => {
    it('clears items and the coupon', async () => {
      const c = await shopper();
      const v = (await createProduct(t.prisma, sellerId)).variants[0]!;
      await createCoupon(t.prisma, { code: 'CLEARME' });
      await c.post('/api/v1/cart/items', { variantId: v.id, quantity: 2 }).expect(200);
      await c.post('/api/v1/cart/coupon', { code: 'CLEARME' }).expect(200);
      const cleared = (await c.delete('/api/v1/cart').expect(200)).body as CartView;
      expect(cleared.items).toEqual([]);
      expect(cleared.coupon).toBeNull();
      expect(await t.prisma.cart.findUnique({ where: { userId: c.userId } })).toMatchObject({
        couponCode: null,
      });
      expect((await c.get('/api/v1/cart/count').expect(200)).body.count).toBe(0);
    });

    it('merges a guest cart: sums quantities, caps, skips unavailable items', async () => {
      const c = await shopper();
      const existing = (await createProduct(t.prisma, sellerId, { stock: 6 })).variants[0]!;
      const fresh = (await createProduct(t.prisma, sellerId, { stock: 20 })).variants[0]!;
      const soldOut = (await createProduct(t.prisma, sellerId, { stock: 0 })).variants[0]!;
      await c.post('/api/v1/cart/items', { variantId: existing.id, quantity: 4 }).expect(200);

      const merged = await c
        .post('/api/v1/cart/merge', {
          items: [
            { variantId: existing.id, quantity: 3 }, // 4 + 3 = 7 → capped at stock 6
            { variantId: fresh.id, quantity: 2 },
            { variantId: fresh.id, quantity: 1 }, // duplicates are summed
            { variantId: soldOut.id, quantity: 1 },
            { variantId: 'ghost-variant', quantity: 1 },
          ],
        })
        .expect(200);
      const view = merged.body as CartView;
      const by = (id: string) => view.items.find((i) => i.variantId === id);
      expect(by(existing.id)?.quantity).toBe(6);
      expect(by(fresh.id)?.quantity).toBe(3);
      expect(by(soldOut.id)).toBeUndefined();
      expect(view.warnings).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/Only 6 unit\(s\)/),
          expect.stringMatching(/2 item\(s\) from your previous cart/),
        ]),
      );
      expect(await t.prisma.cartItem.count({ where: { cart: { userId: c.userId } } })).toBe(2);

      await c.post('/api/v1/cart/merge', { items: [] }).expect(200);
      await c
        .post('/api/v1/cart/merge', { items: [{ variantId: fresh.id, quantity: 11 }] })
        .expect(400);
    });
  });

  describe('POST /cart/preview (guest)', () => {
    it('prices a guest cart without persisting anything', async () => {
      const ok = (
        await createProduct(t.prisma, sellerId, { pricePaise: 60_000, mrpPaise: 80_000, stock: 2 })
      ).variants[0]!;
      const oos = (await createProduct(t.prisma, sellerId, { stock: 0 })).variants[0]!;
      const cartsBefore = await t.prisma.cart.count();
      const res = await t
        .http()
        .post('/api/v1/cart/preview')
        .send({
          items: [
            { variantId: ok.id, quantity: 3 },
            { variantId: oos.id, quantity: 1 },
            { variantId: 'ghost', quantity: 1 },
          ],
        })
        .expect(200);
      const view = res.body as CartView;
      expect(view.id).toBe('guest');
      expect(view.items.map((i) => i.variantId)).toEqual([ok.id, oos.id]);
      expect(view.items[0]).toMatchObject({
        id: ok.id,
        quantity: 2,
        availableQty: 2,
        inStock: true,
        lineTotalPaise: 120_000,
      });
      expect(view.items[1]).toMatchObject({ inStock: false, availableQty: 0 });
      expect(view.summary).toMatchObject({
        itemCount: 2,
        itemsTotalPaise: 120_000,
        shippingPaise: 0,
      });
      expect(view.coupon).toBeNull();
      expect(view.warnings.length).toBeGreaterThanOrEqual(2);
      expect(await t.prisma.cart.count()).toBe(cartsBefore);
    });

    it('never reveals products that are not public (drafts, archived, suspended sellers)', async () => {
      const { product, variants } = await createProduct(t.prisma, sellerId, {
        title: 'Secret Draft Phone',
        stock: 5,
      });
      await t.prisma.product.update({
        where: { id: product.id },
        data: { status: 'DRAFT', publishedAt: null },
      });
      const oos = (await createProduct(t.prisma, sellerId, { title: 'Sold Out Case', stock: 0 }))
        .variants[0]!;
      const res = await t
        .http()
        .post('/api/v1/cart/preview')
        .send({
          items: [
            { variantId: variants[0]!.id, quantity: 1 },
            { variantId: oos.id, quantity: 1 },
          ],
        })
        .expect(200);
      expect(JSON.stringify(res.body)).not.toContain('Secret Draft Phone');
      expect(JSON.stringify(res.body)).not.toContain(product.id);
      expect(res.body.items.map((i: { variantId: string }) => i.variantId)).toEqual([oos.id]);
      expect(res.body.items[0]).toMatchObject({ title: 'Sold Out Case', inStock: false });
      expect(res.body.warnings).toEqual(
        expect.arrayContaining([
          '"Sold Out Case" is currently unavailable and was not included in your total.',
          '1 item(s) in your cart are no longer available and were removed.',
        ]),
      );
    });

    it('previews coupons without per-user limits', async () => {
      const v = (
        await createProduct(t.prisma, sellerId, {
          pricePaise: 100_000,
          mrpPaise: 100_000,
          stock: 5,
        })
      ).variants[0]!;
      await createCoupon(t.prisma, {
        code: 'WELCOME50',
        type: 'FLAT',
        value: 5_000,
        firstOrderOnly: true,
        usagePerUser: 1,
      });
      const res = await t
        .http()
        .post('/api/v1/cart/preview')
        .send({ items: [{ variantId: v.id, quantity: 1 }], couponCode: 'welcome50' })
        .expect(200);
      expect(res.body.coupon).toMatchObject({
        code: 'WELCOME50',
        applied: true,
        discountPaise: 5_000,
      });
      expect(res.body.summary.totalPaise).toBe(95_000);
      const bad = await t
        .http()
        .post('/api/v1/cart/preview')
        .send({ items: [{ variantId: v.id, quantity: 1 }], couponCode: 'NOPE123' })
        .expect(200);
      expect(bad.body.coupon).toEqual({
        code: 'NOPE123',
        applied: false,
        discountPaise: 0,
        message: 'Invalid coupon code',
      });
      await t
        .http()
        .post('/api/v1/cart/preview')
        .send({ items: [{ variantId: v.id, quantity: 0 }] })
        .expect(400);
    });
  });

  describe('coupons on the cart', () => {
    let c: BearerClient;
    let variantId: string;

    beforeAll(async () => {
      c = await shopper();
      variantId = (
        await createProduct(t.prisma, sellerId, { pricePaise: 40_000, mrpPaise: 50_000, stock: 10 })
      ).variants[0]!.id;
      await c.post('/api/v1/cart/items', { variantId, quantity: 1 }).expect(200);
    });

    const expectInvalid = async (code: string, reason: string, message?: RegExp) => {
      const res = await c.post('/api/v1/cart/coupon', { code }).expect(422);
      expect(res.body.code).toBe('COUPON_INVALID');
      expect(res.body.details).toEqual({ reason });
      if (message) expect(res.body.message).toMatch(message);
      expect(
        (await t.prisma.cart.findUniqueOrThrow({ where: { userId: c.userId } })).couponCode,
      ).toBeNull();
    };

    it('rejects unknown codes and each engine rejection reason', async () => {
      await expectInvalid('NOSUCHCODE', 'NOT_FOUND', /^Invalid coupon code$/);
      await createCoupon(t.prisma, { code: 'BIGSPEND', minOrderPaise: 100_000 });
      await expectInvalid('BIGSPEND', 'MIN_ORDER_NOT_MET', /Add items worth ₹600 more/);
      await createCoupon(t.prisma, { code: 'OLDDEAL', endsAt: new Date(Date.now() - 60_000) });
      await expectInvalid('OLDDEAL', 'EXPIRED', /expired/);
      await createCoupon(t.prisma, {
        code: 'SOONDEAL',
        startsAt: new Date(Date.now() + 86_400_000),
      });
      await expectInvalid('SOONDEAL', 'NOT_STARTED');
      await createCoupon(t.prisma, { code: 'PAUSED', isActive: false });
      await expectInvalid('PAUSED', 'INACTIVE');
      await createCoupon(t.prisma, { code: 'SOLDOUT', usageLimit: 2, usedCount: 2 });
      await expectInvalid('SOLDOUT', 'USAGE_LIMIT_REACHED');
      await createCoupon(t.prisma, { code: 'OTHERSTORE', sellerId: otherSellerId });
      await expectInvalid('OTHERSTORE', 'NOT_APPLICABLE');
      await c.post('/api/v1/cart/coupon', { code: 'x' }).expect(400);
    });

    it('enforces first-order-only and the per-user redemption limit', async () => {
      const first = await createCoupon(t.prisma, { code: 'FIRSTBUY', firstOrderOnly: true });
      const view = await c.post('/api/v1/cart/coupon', { code: 'FIRSTBUY' }).expect(200);
      expect(view.body.coupon).toMatchObject({ code: 'FIRSTBUY', applied: true });
      await c.delete('/api/v1/cart/coupon').expect(200);

      const limited = await createCoupon(t.prisma, { code: 'TWICEONLY', usagePerUser: 2 });
      await redeemCoupon(t.prisma, limited.id, c.userId);
      await c.post('/api/v1/cart/coupon', { code: 'TWICEONLY' }).expect(200); // 1 of 2 used
      await c.delete('/api/v1/cart/coupon').expect(200);
      await redeemCoupon(t.prisma, limited.id, c.userId);
      await expectInvalid('TWICEONLY', 'USER_LIMIT_REACHED', /already used/);

      // redeemCoupon placed CONFIRMED orders, so this user is no longer a first-time buyer
      expect(first.firstOrderOnly).toBe(true);
      await expectInvalid('FIRSTBUY', 'FIRST_ORDER_ONLY', /first order/);
    });

    it('stores the code on success, keeps it when it becomes invalid and can remove it', async () => {
      const coupon = await createCoupon(t.prisma, { code: 'TENOFF', type: 'PERCENT', value: 1000 });
      const applied = (await c.post('/api/v1/cart/coupon', { code: ' tenoff ' }).expect(200))
        .body as CartView;
      expect(applied.coupon).toEqual({
        code: 'TENOFF',
        applied: true,
        discountPaise: 4_000,
        message: 'Coupon applied: you save ₹40.',
      });
      expect(applied.summary.couponDiscountPaise).toBe(4_000);
      expect(
        (await t.prisma.cart.findUniqueOrThrow({ where: { userId: c.userId } })).couponCode,
      ).toBe('TENOFF');

      await t.prisma.coupon.update({ where: { id: coupon.id }, data: { isActive: false } });
      const stale = (await c.get('/api/v1/cart').expect(200)).body as CartView;
      expect(stale.coupon).toEqual({
        code: 'TENOFF',
        applied: false,
        discountPaise: 0,
        message: 'This coupon is not active.',
      });
      expect(stale.summary.couponDiscountPaise).toBe(0);

      await t.prisma.coupon.delete({ where: { id: coupon.id } });
      const gone = (await c.get('/api/v1/cart').expect(200)).body as CartView;
      expect(gone.coupon).toEqual({
        code: 'TENOFF',
        applied: false,
        discountPaise: 0,
        message: 'Invalid coupon code',
      });

      const removed = (await c.delete('/api/v1/cart/coupon').expect(200)).body as CartView;
      expect(removed.coupon).toBeNull();
      expect(
        (await t.prisma.cart.findUniqueOrThrow({ where: { userId: c.userId } })).couponCode,
      ).toBeNull();
    });

    it('a cancelled order does not count against first-order-only', async () => {
      const fresh = await shopper();
      await fresh.post('/api/v1/cart/items', { variantId, quantity: 1 }).expect(200);
      await createOrder(t.prisma, fresh.userId, { status: 'CANCELLED' });
      await createCoupon(t.prisma, { code: 'NEWBIE', firstOrderOnly: true });
      await fresh.post('/api/v1/cart/coupon', { code: 'NEWBIE' }).expect(200);
    });
  });
});
