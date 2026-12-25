import { LIMITS, type CategoryNode, type ProductDetail } from '@rshub/shared';
import { CatalogModule } from '../src/modules/catalog/catalog.module.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createBrand, seedProduct } from './helpers/catalog-fixtures.js';
import { createSeller, createUser, loginBearer, userClient } from './helpers/factories.js';

describe('Public catalog: categories, brands, product pages, stores (e2e)', () => {
  let t: TestApp;
  let seller: Awaited<ReturnType<typeof createSeller>>['seller'];
  let pendingSeller: Awaited<ReturnType<typeof createSeller>>['seller'];
  let shoe: Awaited<ReturnType<typeof seedProduct>>;
  let nikeId: string;

  beforeAll(async () => {
    t = await createTestApp({ features: [CatalogModule] });
    await t.reset();
    seller = (await createSeller(t.prisma)).seller;
    await t.prisma.seller.update({ where: { id: seller.id }, data: { description: 'Quality footwear', ratingAvg: 4.26, pickupCity: 'Mumbai', pickupState: 'MH' } });
    pendingSeller = (await createSeller(t.prisma, { status: 'PENDING_REVIEW' })).seller;
    const nike = await createBrand(t.prisma, 'Nike', { isFeatured: true });
    nikeId = nike.id;
    await createBrand(t.prisma, 'Puma');
    await createBrand(t.prisma, 'Hidden Brand', { isActive: false });

    shoe = await seedProduct(t.prisma, seller.id, {
      title: 'Nike Pegasus Running Shoes',
      categorySlug: 'shoes',
      brandId: nike.id,
      ratingAvg: 4.33,
      ratingCount: 3,
      variants: [
        { color: 'Red', colorHex: null, size: '8', pricePaise: 799_900, mrpPaise: 999_900, stock: 25 },
        { color: 'Red', colorHex: '#ff0000', size: '9', pricePaise: 749_900, mrpPaise: 999_900, stock: 0 },
        { color: 'White', colorHex: '#ffffff', size: '9', pricePaise: 849_900, mrpPaise: 999_900, stock: 3 },
        { color: 'Green', size: '10', pricePaise: 100_000, mrpPaise: 100_000, stock: 50, isActive: false },
      ],
    });
    // the second image belongs to the White variant
    const img = await t.prisma.productImage.findFirstOrThrow({ where: { productId: shoe.product.id, position: 1 } });
    await t.prisma.productImage.update({ where: { id: img.id }, data: { variantId: shoe.variants[2]!.id, alt: 'White pair' } });
    await t.prisma.product.update({
      where: { id: shoe.product.id },
      data: { specifications: [{ group: 'General', items: [{ label: 'Sole', value: 'Rubber' }] }], warranty: '6 months', tags: ['running'] },
    });
    // reviews: only APPROVED ones count in the breakdown
    for (const [rating, status] of [[5, 'APPROVED'], [5, 'APPROVED'], [3, 'APPROVED'], [1, 'PENDING'], [2, 'REJECTED']] as const) {
      const u = await createUser(t.prisma);
      await t.prisma.review.create({ data: { productId: shoe.product.id, userId: u.id, rating, status } });
    }
  });
  afterAll(async () => t.close());

  describe('GET /products/:slug', () => {
    it('returns ProductDetail with variants, options, images, breadcrumbs, seller and rating breakdown', async () => {
      const res = await t.http().get(`/api/v1/products/${shoe.product.slug}`).expect(200);
      const d = res.body as ProductDetail;
      expect(d).toMatchObject({
        id: shoe.product.id,
        slug: shoe.product.slug,
        title: 'Nike Pegasus Running Shoes',
        brand: { id: nikeId, name: 'Nike', slug: 'nike' },
        // card price = default variant (first)
        pricePaise: 799_900,
        mrpPaise: 999_900,
        discountPercent: 20,
        ratingAvg: 4.3,
        ratingCount: 3,
        inStock: true,
        description: expect.any(String),
        highlights: ['Genuine product'],
        specifications: [{ group: 'General', items: [{ label: 'Sole', value: 'Rubber' }] }],
        category: { name: 'Shoes', slug: 'shoes', breadcrumbs: [{ name: 'Fashion', slug: 'fashion' }, { name: 'Shoes', slug: 'shoes' }] },
        seller: { id: seller.id, storeName: seller.storeName, slug: seller.slug, ratingAvg: 4.3, joinedAt: expect.any(String) },
        isReturnable: true,
        returnWindowDays: 7,
        warranty: '6 months',
        countryOfOrigin: 'India',
        ratingBreakdown: { '1': 0, '2': 0, '3': 1, '4': 0, '5': 2 },
        tags: ['running'],
        updatedAt: expect.any(String),
      });
      // inactive variants are hidden; availableQty is capped
      expect(d.variants).toHaveLength(3);
      expect(d.variants[0]).toMatchObject({ color: 'Red', size: '8', inStock: true, availableQty: LIMITS.maxQtyPerLine, isDefault: true, discountPercent: 20 });
      expect(d.variants[1]).toMatchObject({ color: 'Red', size: '9', inStock: false, availableQty: 0, pricePaise: 749_900 });
      expect(d.variants[2]).toMatchObject({ color: 'White', availableQty: 3, attributes: {} });
      expect(d.options).toEqual([
        { name: 'color', values: [{ value: 'Red', hex: '#ff0000' }, { value: 'White', hex: '#ffffff' }] },
        { name: 'size', values: [{ value: '8' }, { value: '9' }] },
      ]);
      expect(d.images).toHaveLength(2);
      expect(d.images[1]).toMatchObject({ alt: 'White pair', variantId: shoe.variants[2]!.id });
      expect(d.defaultVariantId).toBe(shoe.variants[0]!.id);
      expect(d.hoverImageUrl).toBe(d.images[1]!.url);
    });

    it('404s for unknown, non-public products and products of unapproved sellers', async () => {
      const draft = await seedProduct(t.prisma, seller.id, { title: 'Draft Sneakers', status: 'DRAFT', categorySlug: 'shoes' });
      const pending = await seedProduct(t.prisma, pendingSeller.id, { title: 'Pending Seller Sneakers', categorySlug: 'shoes' });
      for (const slug of ['no-such-product', draft.product.slug, pending.product.slug]) {
        const res = await t.http().get(`/api/v1/products/${slug}`).expect(404);
        expect(res.body.code).toBe('NOT_FOUND');
      }
    });

    it('counts views and records history only for signed-in users with personalisation on', async () => {
      const { viewCount: before, updatedAt: updatedBefore } = await t.prisma.product.findUniqueOrThrow({ where: { id: shoe.product.id } });
      const { client: shopper } = await userClient(t.app, t.prisma);
      await shopper.get(`/api/v1/products/${shoe.product.slug}`).expect(200);
      await shopper.get(`/api/v1/products/${shoe.product.slug}`).expect(200);
      await t.http().get(`/api/v1/products/${shoe.product.slug}`).expect(200);
      const optedOut = await createUser(t.prisma);
      await t.prisma.user.update({ where: { id: optedOut.id }, data: { personalizationEnabled: false } });
      const privateClient = await loginBearer(t.app, optedOut.email!);
      await privateClient.get(`/api/v1/products/${shoe.product.slug}`).expect(200);

      const after = await t.prisma.product.findUniqueOrThrow({ where: { id: shoe.product.id } });
      expect(after.viewCount).toBe(before + 4);
      // view counting must not bump updatedAt (sitemap lastmod)
      expect(after.updatedAt.toISOString()).toBe(updatedBefore.toISOString());
      const view = await t.prisma.productView.findUniqueOrThrow({ where: { userId_productId: { userId: shopper.userId, productId: shoe.product.id } } });
      expect(view.count).toBe(2);
      expect(await t.prisma.productView.count({ where: { userId: optedOut.id } })).toBe(0);
    });
  });

  describe('GET /me/recently-viewed', () => {
    it('requires a session, lists newest first (public only) and is empty when personalisation is off', async () => {
      await t.http().get('/api/v1/me/recently-viewed').expect(401);
      const { client: c, user } = await userClient(t.app, t.prisma);
      const a = await seedProduct(t.prisma, seller.id, { title: 'Viewed First Tee', categorySlug: 'mens-fashion' });
      const b = await seedProduct(t.prisma, seller.id, { title: 'Viewed Second Tee', categorySlug: 'mens-fashion' });
      await c.get(`/api/v1/products/${a.product.slug}`).expect(200);
      await c.get(`/api/v1/products/${b.product.slug}`).expect(200);
      let list = (await c.get('/api/v1/me/recently-viewed').expect(200)).body;
      expect(list.map((p: { id: string }) => p.id)).toEqual([b.product.id, a.product.id]);
      // a product that stops being public disappears from the shelf
      await t.prisma.product.update({ where: { id: b.product.id }, data: { status: 'ARCHIVED' } });
      list = (await c.get('/api/v1/me/recently-viewed').expect(200)).body;
      expect(list.map((p: { id: string }) => p.id)).toEqual([a.product.id]);
      await t.prisma.user.update({ where: { id: user.id }, data: { personalizationEnabled: false } });
      await t.redis.del(`uctx:${user.id}`);
      expect((await c.get('/api/v1/me/recently-viewed').expect(200)).body).toEqual([]);
    });
  });

  describe('GET /products/:slug/related', () => {
    it('returns same-category products first, then same-brand, never itself', async () => {
      const sameCat = await seedProduct(t.prisma, seller.id, { title: 'Bata Formal Shoes', categorySlug: 'shoes', soldCount: 10 });
      const sameBrand = await seedProduct(t.prisma, seller.id, { title: 'Nike Sports Watch', categorySlug: 'watches', brandId: nikeId });
      await seedProduct(t.prisma, seller.id, { title: 'Unrelated Book', categorySlug: 'books' });
      const res = await t.http().get(`/api/v1/products/${shoe.product.slug}/related`).expect(200);
      const relatedIds = res.body.map((c: { id: string }) => c.id);
      expect(relatedIds).not.toContain(shoe.product.id);
      expect(relatedIds[0]).toBe(sameCat.product.id);
      expect(relatedIds.at(-1)).toBe(sameBrand.product.id);
      expect(relatedIds).toHaveLength(2);
      const limited = await t.http().get(`/api/v1/products/${shoe.product.slug}/related?limit=1`).expect(200);
      expect(limited.body).toHaveLength(1);
      await t.http().get('/api/v1/products/nope/related').expect(404);
    });
  });

  describe('categories', () => {
    it('GET /categories returns the active tree with productCount including descendants', async () => {
      await t.prisma.category.update({ where: { slug: 'grocery' }, data: { isActive: false } });
      await t.redis.client.flushdb();
      const tree = (await t.http().get('/api/v1/categories').expect(200)).body as CategoryNode[];
      const fashion = tree.find((c) => c.slug === 'fashion')!;
      const shoes = fashion.children.find((c) => c.slug === 'shoes')!;
      expect(shoes.productCount).toBe(2); // Pegasus + Bata (the draft is not public)
      const directFashion = await t.prisma.product.count({
        where: { status: 'ACTIVE', deletedAt: null, seller: { status: 'APPROVED' }, category: { path: { startsWith: fashion.id } } },
      });
      expect(directFashion).toBeGreaterThan(2);
      expect(fashion.productCount).toBe(directFashion);
      expect(fashion.children.map((c) => c.slug)).toEqual(['mens-fashion', 'womens-fashion', 'kids-fashion', 'shoes', 'watches', 'bags', 'jewellery', 'accessories']);
      expect(tree.find((c) => c.slug === 'grocery')).toBeUndefined();
      expect(shoes).toMatchObject({ parentId: fashion.id, children: [] });
    });

    it('serves the tree from Redis until the catalog cache is invalidated', async () => {
      const keys = await t.redis.client.keys('*catalog:categories:tree');
      expect(keys).toHaveLength(1);
      await t.prisma.category.update({ where: { slug: 'books' }, data: { name: 'Books & Magazines' } });
      let tree = (await t.http().get('/api/v1/categories').expect(200)).body as CategoryNode[];
      expect(tree.find((c) => c.slug === 'books')!.name).toBe('Books'); // stale (cached)
      await seedProduct(t.prisma, seller.id, { title: 'Novel Paperback', categorySlug: 'books' });
      const { DomainEvents } = await import('../src/common/events/domain-events.js');
      await t.app.get(DomainEvents).emit('product.changed', { productId: shoe.product.id, sellerId: seller.id, change: 'approved' });
      tree = (await t.http().get('/api/v1/categories').expect(200)).body as CategoryNode[];
      expect(tree.find((c) => c.slug === 'books')).toMatchObject({ name: 'Books & Magazines', productCount: 2 });
      // seller.status_changed also invalidates (store visibility changes counts)
      await t.prisma.category.update({ where: { slug: 'books' }, data: { name: 'Books' } });
      await t.app.get(DomainEvents).emit('seller.status_changed', { sellerId: seller.id, userId: 'x', status: 'APPROVED' });
      tree = (await t.http().get('/api/v1/categories').expect(200)).body as CategoryNode[];
      expect(tree.find((c) => c.slug === 'books')!.name).toBe('Books');
    });

    it('GET /categories/:slug returns breadcrumbs and active direct children; 404 when hidden', async () => {
      const res = await t.http().get('/api/v1/categories/shoes').expect(200);
      expect(res.body).toMatchObject({
        name: 'Shoes',
        slug: 'shoes',
        breadcrumbs: [{ name: 'Fashion', slug: 'fashion' }, { name: 'Shoes', slug: 'shoes' }],
        children: [],
        description: null,
        metaTitle: null,
      });
      const fashion = (await t.http().get('/api/v1/categories/fashion').expect(200)).body;
      expect(fashion.breadcrumbs).toEqual([{ name: 'Fashion', slug: 'fashion' }]);
      expect(fashion.children).toHaveLength(8);
      expect(fashion.children[0]).toEqual({ id: expect.any(String), name: "Men's Fashion", slug: 'mens-fashion', imageUrl: null });
      await t.http().get('/api/v1/categories/grocery').expect(404);
      await t.http().get('/api/v1/categories/nope').expect(404);
      // a child of an inactive parent is hidden too
      await t.prisma.category.update({ where: { slug: 'home-and-kitchen' }, data: { isActive: false } });
      await t.http().get('/api/v1/categories/furniture').expect(404);
      await t.prisma.category.update({ where: { slug: 'home-and-kitchen' }, data: { isActive: true } });
    });
  });

  describe('brands', () => {
    it('GET /brands lists active brands; ?featured=true filters', async () => {
      const all = (await t.http().get('/api/v1/brands').expect(200)).body;
      expect(all.map((b: { slug: string }) => b.slug)).toEqual(['nike', 'puma']);
      expect(all[0]).toEqual({ id: nikeId, name: 'Nike', slug: 'nike', logoUrl: 'https://cdn.test/nike.webp' });
      const featured = (await t.http().get('/api/v1/brands?featured=true').expect(200)).body;
      expect(featured.map((b: { slug: string }) => b.slug)).toEqual(['nike']);
      expect((await t.http().get('/api/v1/brands?featured=false').expect(200)).body).toHaveLength(2);
    });

    it('GET /brands/:slug returns BrandDetail with public product count', async () => {
      const res = await t.http().get('/api/v1/brands/nike').expect(200);
      expect(res.body).toMatchObject({ id: nikeId, name: 'Nike', slug: 'nike', isFeatured: true, description: null, productCount: 2 });
      await t.http().get('/api/v1/brands/hidden-brand').expect(404);
    });
  });

  describe('stores', () => {
    it('GET /stores/:slug returns SellerPublicProfile for APPROVED sellers only', async () => {
      const res = await t.http().get(`/api/v1/stores/${seller.slug}`).expect(200);
      const publicCount = await t.prisma.product.count({ where: { sellerId: seller.id, status: 'ACTIVE', deletedAt: null } });
      expect(res.body).toEqual({
        id: seller.id,
        storeName: seller.storeName,
        slug: seller.slug,
        description: 'Quality footwear',
        logoUrl: null,
        bannerUrl: null,
        ratingAvg: 4.3,
        productCount: publicCount,
        joinedAt: seller.createdAt.toISOString(),
        location: 'Mumbai, Maharashtra',
      });
      expect(JSON.stringify(res.body)).not.toMatch(/pan|bank|gstin|email|phone/i);
      await t.http().get(`/api/v1/stores/${pendingSeller.slug}`).expect(404);
    });

    it('GET /stores/:slug/products searches within the store', async () => {
      const other = (await createSeller(t.prisma)).seller;
      await seedProduct(t.prisma, other.id, { title: 'Other Store Running Shoes', categorySlug: 'shoes' });
      const res = await t.http().get(`/api/v1/stores/${seller.slug}/products?q=shoes&sort=price_asc`).expect(200);
      expect(res.body.items.map((i: { title: string }) => i.title)).toEqual(['Bata Formal Shoes', 'Nike Pegasus Running Shoes']);
      expect(res.body.facets).toBeDefined();
      await t.http().get(`/api/v1/stores/${pendingSeller.slug}/products`).expect(404);
    });
  });

  describe('sitemap', () => {
    it('GET /sitemap/products pages public product slugs with updatedAt', async () => {
      const total = await t.prisma.product.count({ where: { status: 'ACTIVE', deletedAt: null, seller: { status: 'APPROVED' } } });
      const res = await t.http().get('/api/v1/sitemap/products?pageSize=2&page=1').expect(200);
      expect(res.body).toMatchObject({ page: 1, pageSize: 2, total, totalPages: Math.ceil(total / 2) });
      expect(res.body.items[0]).toEqual({ slug: expect.any(String), updatedAt: expect.any(String) });
      const all = (await t.http().get('/api/v1/sitemap/products?pageSize=5000').expect(200)).body.items.map((i: { slug: string }) => i.slug);
      expect(all).toContain(shoe.product.slug);
      expect(all.some((s: string) => s.startsWith('draft-sneakers') || s.startsWith('pending-seller'))).toBe(false);
    });

    it('GET /sitemap/categories lists visible categories only', async () => {
      const res = await t.http().get('/api/v1/sitemap/categories').expect(200);
      const slugs = res.body.map((c: { slug: string }) => c.slug);
      expect(slugs).toContain('shoes');
      expect(slugs).not.toContain('grocery');
      expect(res.body[0]).toEqual({ slug: expect.any(String), updatedAt: expect.any(String) });
    });
  });
});
