import type { CartView, Paginated, ProductCard } from '@rshub/shared';
import { WishlistModule } from '../src/modules/wishlist/wishlist.module.js';
import type { BearerClient } from './helpers/clients.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { setStock } from './helpers/cart-fixtures.js';
import { createProduct, createSeller, userClient } from './helpers/factories.js';

describe('Wishlist (e2e)', () => {
  let t: TestApp;
  let sellerId: string;

  beforeAll(async () => {
    t = await createTestApp({ features: [WishlistModule] });
    await t.reset();
    sellerId = (await createSeller(t.prisma)).seller.id;
  });
  afterAll(async () => t.close());

  async function shopper(): Promise<BearerClient> {
    return (await userClient(t.app, t.prisma)).client;
  }
  const rows = (userId: string) => t.prisma.wishlistItem.count({ where: { wishlist: { userId } } });

  it('requires a session', async () => {
    await t.http().get('/api/v1/wishlist').expect(401);
    await t.http().post('/api/v1/wishlist').send({ productId: 'x' }).expect(401);
  });

  it('adds idempotently (including concurrent double taps) and only public products', async () => {
    const c = await shopper();
    const { product } = await createProduct(t.prisma, sellerId);
    const res = await c.post('/api/v1/wishlist', { productId: product.id }).expect(200);
    expect(res.body).toEqual({ productId: product.id, wishlisted: true });
    await c.post('/api/v1/wishlist', { productId: product.id }).expect(200);
    const both = await Promise.all([
      c.post('/api/v1/wishlist', { productId: product.id }),
      c.post('/api/v1/wishlist', { productId: product.id }),
    ]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect(await rows(c.userId)).toBe(1);

    const other = (await createProduct(t.prisma, sellerId)).product;
    await Promise.all([
      c.post('/api/v1/wishlist', { productId: other.id }),
      c.post('/api/v1/wishlist', { productId: other.id }),
    ]);
    expect(await rows(c.userId)).toBe(2);
    expect(await t.prisma.wishlist.count({ where: { userId: c.userId } })).toBe(1);

    const draft = (await createProduct(t.prisma, sellerId)).product;
    await t.prisma.product.update({ where: { id: draft.id }, data: { status: 'DRAFT' } });
    expect((await c.post('/api/v1/wishlist', { productId: draft.id }).expect(404)).body.code).toBe(
      'NOT_FOUND',
    );
    await c.post('/api/v1/wishlist', { productId: 'missing-product' }).expect(404);
    expect((await c.post('/api/v1/wishlist', {}).expect(400)).body.code).toBe('VALIDATION_FAILED');
  });

  it('lists ProductCards newest first, hides (but keeps) non-public products, and returns heart ids', async () => {
    const c = await shopper();
    const p1 = (
      await createProduct(t.prisma, sellerId, {
        title: 'Wish One',
        pricePaise: 20_000,
        mrpPaise: 40_000,
      })
    ).product;
    const p2 = (await createProduct(t.prisma, sellerId, { title: 'Wish Two' })).product;
    const p3 = (await createProduct(t.prisma, sellerId, { title: 'Wish Three' })).product;
    for (const p of [p1, p2, p3]) await c.post('/api/v1/wishlist', { productId: p.id }).expect(200);
    await t.prisma.product.update({ where: { id: p2.id }, data: { status: 'ARCHIVED' } });

    const list = (await c.get('/api/v1/wishlist?page=1&pageSize=1').expect(200))
      .body as Paginated<ProductCard>;
    expect(list).toMatchObject({ page: 1, pageSize: 1, total: 2, totalPages: 2 });
    expect(list.items[0]!.id).toBe(p3.id);
    const page2 = (await c.get('/api/v1/wishlist?page=2&pageSize=1').expect(200))
      .body as Paginated<ProductCard>;
    expect(page2.items[0]).toMatchObject({
      id: p1.id,
      title: 'Wish One',
      pricePaise: 20_000,
      mrpPaise: 40_000,
      discountPercent: 50,
      inStock: true,
    });
    expect(page2.items[0]!.defaultVariantId).toBeTruthy();
    expect(page2.items[0]!.imageUrl).toBe('https://cdn.test/p1.webp');

    expect((await c.get('/api/v1/wishlist/ids').expect(200)).body).toEqual({
      productIds: [p3.id, p1.id],
    });
    expect(await rows(c.userId)).toBe(3); // the hidden product is kept
    await c.get('/api/v1/wishlist?pageSize=500').expect(400);

    // another user sees nothing
    const other = await shopper();
    expect((await other.get('/api/v1/wishlist').expect(200)).body).toMatchObject({
      items: [],
      total: 0,
    });
    expect((await other.get('/api/v1/wishlist/ids').expect(200)).body).toEqual({ productIds: [] });
  });

  it('removes idempotently with 204', async () => {
    const c = await shopper();
    const { product } = await createProduct(t.prisma, sellerId);
    await c.post('/api/v1/wishlist', { productId: product.id }).expect(200);
    await c.delete(`/api/v1/wishlist/${product.id}`).expect(204);
    await c.delete(`/api/v1/wishlist/${product.id}`).expect(204);
    await c.delete('/api/v1/wishlist/never-added').expect(204);
    expect(await rows(c.userId)).toBe(0);
  });

  describe('move to cart', () => {
    it('adds the default variant (qty 1), removes the wishlist entry and returns the CartView', async () => {
      const c = await shopper();
      const { product, variants } = await createProduct(t.prisma, sellerId, {
        variants: 2,
        stock: 5,
      });
      await c.post('/api/v1/wishlist', { productId: product.id }).expect(200);
      const res = await c.post(`/api/v1/wishlist/${product.id}/move-to-cart`).expect(200);
      const view = res.body as CartView;
      expect(view.items).toHaveLength(1);
      expect(view.items[0]).toMatchObject({
        variantId: variants[0]!.id,
        productId: product.id,
        quantity: 1,
      });
      expect(await rows(c.userId)).toBe(0);
      // no longer in the wishlist → 404, cart unchanged
      expect(
        (await c.post(`/api/v1/wishlist/${product.id}/move-to-cart`).expect(404)).body.code,
      ).toBe('NOT_FOUND');
      expect(
        (await t.prisma.cartItem.findFirstOrThrow({ where: { cart: { userId: c.userId } } }))
          .quantity,
      ).toBe(1);
    });

    it('falls back to another in-stock variant when the default is sold out', async () => {
      const c = await shopper();
      const { product, variants } = await createProduct(t.prisma, sellerId, {
        variants: 2,
        stock: 5,
      });
      await setStock(t.prisma, variants[0]!.id, 0);
      await c.post('/api/v1/wishlist', { productId: product.id }).expect(200);
      const view = (await c.post(`/api/v1/wishlist/${product.id}/move-to-cart`).expect(200))
        .body as CartView;
      expect(view.items[0]!.variantId).toBe(variants[1]!.id);
    });

    it('409 OUT_OF_STOCK when nothing is in stock (wishlist entry kept)', async () => {
      const c = await shopper();
      const { product, variants } = await createProduct(t.prisma, sellerId, {
        variants: 2,
        stock: 0,
      });
      expect(variants).toHaveLength(2);
      await c.post('/api/v1/wishlist', { productId: product.id }).expect(200);
      const res = await c.post(`/api/v1/wishlist/${product.id}/move-to-cart`).expect(409);
      expect(res.body.code).toBe('OUT_OF_STOCK');
      expect(await rows(c.userId)).toBe(1);
      expect(await t.prisma.cartItem.count({ where: { cart: { userId: c.userId } } })).toBe(0);
    });

    it('increments an existing cart line and is safe against concurrent double taps', async () => {
      const c = await shopper();
      const { product, variants } = await createProduct(t.prisma, sellerId, { stock: 10 });
      await c.post('/api/v1/cart/items', { variantId: variants[0]!.id, quantity: 2 }).expect(200);
      await c.post('/api/v1/wishlist', { productId: product.id }).expect(200);
      const results = await Promise.all([
        c.post(`/api/v1/wishlist/${product.id}/move-to-cart`),
        c.post(`/api/v1/wishlist/${product.id}/move-to-cart`),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 404]);
      const line = await t.prisma.cartItem.findFirstOrThrow({
        where: { cart: { userId: c.userId } },
      });
      expect(line.quantity).toBe(3);
    });

    it('404 for products that are not public', async () => {
      const c = await shopper();
      const { product } = await createProduct(t.prisma, sellerId);
      await c.post('/api/v1/wishlist', { productId: product.id }).expect(200);
      await t.prisma.product.update({ where: { id: product.id }, data: { status: 'ARCHIVED' } });
      await c.post(`/api/v1/wishlist/${product.id}/move-to-cart`).expect(404);
      expect(await rows(c.userId)).toBe(1);
    });
  });
});
