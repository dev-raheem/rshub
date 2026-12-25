import type { ProductCard, SearchResult } from '@rshub/shared';
import { CatalogModule } from '../src/modules/catalog/catalog.module.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createBrand, seedProduct } from './helpers/catalog-fixtures.js';
import { createSeller } from './helpers/factories.js';

describe('Catalog search & listing (e2e)', () => {
  let t: TestApp;
  const slugs: Record<string, string> = {};
  const ids: Record<string, string> = {};
  let sellerSlug: string;
  let otherSellerSlug: string;

  const get = (qs: string) => t.http().get(`/api/v1/products${qs}`);
  const search = async (qs: string): Promise<SearchResult> => (await get(qs).expect(200)).body as SearchResult;
  const titles = (r: SearchResult) => r.items.map((i: ProductCard) => i.title);

  beforeAll(async () => {
    t = await createTestApp({ features: [CatalogModule] });
    await t.reset();
    const { seller } = await createSeller(t.prisma);
    sellerSlug = seller.slug;
    const other = await createSeller(t.prisma, { state: 'KA' });
    otherSellerSlug = other.seller.slug;
    const pending = await createSeller(t.prisma, { status: 'PENDING_REVIEW' });
    const suspended = await createSeller(t.prisma);
    await t.prisma.seller.update({ where: { id: suspended.seller.id }, data: { status: 'SUSPENDED' } });

    const apple = await createBrand(t.prisma, 'Apple');
    const samsung = await createBrand(t.prisma, 'Samsung');
    const nike = await createBrand(t.prisma, 'Nike');
    const day = 86_400_000;

    const seed = async (key: string, sellerId: string, o: Parameters<typeof seedProduct>[2]) => {
      const { product } = await seedProduct(t.prisma, sellerId, o);
      slugs[key] = product.slug;
      ids[key] = product.id;
    };
    await seed('iphone15', seller.id, {
      title: 'Apple iPhone 15 Pro 128GB',
      brandId: apple.id,
      soldCount: 100,
      ratingAvg: 4.6,
      ratingCount: 40,
      publishedAt: new Date(Date.now() - 5 * day),
      variants: [
        { color: 'Black', size: '128GB', pricePaise: 12_999_900, mrpPaise: 13_999_900, stock: 5 },
        { color: 'Blue', size: '256GB', pricePaise: 13_999_900, mrpPaise: 14_999_900, stock: 5 },
      ],
    });
    await seed('iphone14', seller.id, {
      title: 'Apple iPhone 14 Smartphone',
      brandId: apple.id,
      soldCount: 300,
      ratingAvg: 4.4,
      ratingCount: 90,
      publishedAt: new Date(Date.now() - 40 * day),
      variants: [{ color: 'Black', pricePaise: 6_999_900, mrpPaise: 7_999_900, stock: 0 }],
    });
    await seed('galaxy', other.seller.id, {
      title: 'Samsung Galaxy S24 Ultra',
      brandId: samsung.id,
      soldCount: 50,
      ratingAvg: 4.5,
      ratingCount: 30,
      publishedAt: new Date(Date.now() - 1 * day),
      variants: [{ color: 'Titanium Gray', pricePaise: 10_999_900, mrpPaise: 13_999_900, stock: 7 }],
    });
    await seed('shoes', seller.id, {
      title: 'Nike Air Zoom Running Shoes',
      categorySlug: 'shoes',
      brandId: nike.id,
      soldCount: 20,
      ratingAvg: 4.2,
      ratingCount: 12,
      publishedAt: new Date(Date.now() - 10 * day),
      variants: [
        { color: 'Red', size: '8', pricePaise: 799_900, mrpPaise: 1_299_900 },
        { color: 'red', size: '9', pricePaise: 799_900, mrpPaise: 1_299_900 },
        { color: 'White', size: '10', pricePaise: 849_900, mrpPaise: 1_299_900 },
      ],
    });
    await seed('wallet', seller.id, {
      title: 'Leather Wallet for Men',
      categorySlug: 'accessories',
      ratingAvg: 3.9,
      ratingCount: 4,
      publishedAt: new Date(Date.now() - 20 * day),
      variants: [{ color: 'Brown', pricePaise: 49_900, mrpPaise: 99_900 }],
    });
    await seed('case', seller.id, {
      title: 'Phone Case for iPhone 15',
      categorySlug: 'accessories',
      soldCount: 5,
      publishedAt: new Date(Date.now() - 30 * day),
      variants: [{ pricePaise: 29_900, mrpPaise: 49_900 }],
    });
    await seed('charger', seller.id, {
      title: 'Wireless Charger Pad 15W',
      categorySlug: 'electronics',
      description: 'Fast wireless charging pad that works with Galaxy and iPhone phones and earbuds.',
      soldCount: 1000,
      publishedAt: new Date(Date.now() - 60 * day),
      variants: [{ pricePaise: 149_900, mrpPaise: 199_900 }],
    });
    // never public
    await seed('draft', seller.id, { title: 'Apple iPhone 13 Draft Listing', brandId: apple.id, status: 'DRAFT' });
    await seed('rejected', seller.id, { title: 'Apple iPhone 12 Rejected Listing', brandId: apple.id, status: 'REJECTED' });
    await seed('pendingReview', seller.id, { title: 'Apple iPhone 16 Pending Review', brandId: apple.id, status: 'PENDING_REVIEW' });
    await seed('archived', seller.id, { title: 'Apple iPhone SE Archived', brandId: apple.id, status: 'ARCHIVED' });
    await seed('deleted', seller.id, { title: 'Apple iPhone XR Deleted', brandId: apple.id, deleted: true });
    await seed('pendingSeller', pending.seller.id, { title: 'Apple iPhone 11 From Pending Seller', brandId: apple.id });
    await seed('suspendedSeller', suspended.seller.id, { title: 'Apple iPhone X From Suspended Seller', brandId: apple.id });
  });
  afterAll(async () => t.close());

  const PUBLIC_KEYS = ['iphone15', 'iphone14', 'galaxy', 'shoes', 'wallet', 'case', 'charger'];
  const HIDDEN_KEYS = ['draft', 'rejected', 'pendingReview', 'archived', 'deleted', 'pendingSeller', 'suspendedSeller'];

  describe('visibility', () => {
    it('lists only ACTIVE, non-deleted products of APPROVED sellers', async () => {
      const r = await search('?pageSize=100');
      expect(r.total).toBe(PUBLIC_KEYS.length);
      expect(r.items.map((i) => i.slug).sort()).toEqual(PUBLIC_KEYS.map((k) => slugs[k]).sort());
    });

    it('never matches hidden products in full-text, typo or autocomplete search', async () => {
      const fts = await search('?q=iphone&pageSize=100');
      const typo = await search('?q=iphnoe&pageSize=100');
      const suggest = (await t.http().get('/api/v1/products/suggest?q=iphone').expect(200)).body;
      const seen = new Set([...fts.items, ...typo.items].map((i) => i.slug).concat(suggest.products.map((p: { slug: string }) => p.slug)));
      for (const k of HIDDEN_KEYS) expect(seen.has(slugs[k]!)).toBe(false);
      expect(fts.items.length).toBeGreaterThan(0);
    });

    it('by-ids skips hidden ids, preserves order and caps at 50', async () => {
      const res = await t.http().get(`/api/v1/products/by-ids?ids=${ids.wallet},${ids.draft},${ids.galaxy},${ids.pendingSeller},${ids.iphone15}`).expect(200);
      expect(res.body.map((c: ProductCard) => c.id)).toEqual([ids.wallet, ids.galaxy, ids.iphone15]);
      const many = Array.from({ length: 51 }, (_, i) => `id${i}`).join(',');
      const bad = await t.http().get(`/api/v1/products/by-ids?ids=${many}`).expect(400);
      expect(bad.body.code).toBe('VALIDATION_FAILED');
    });
  });

  describe('full-text search', () => {
    it('matches partial words via prefix search ("iph", "galax")', async () => {
      const iph = await search('?q=iph&pageSize=100');
      expect(iph.items.map((i) => i.slug)).toEqual(expect.arrayContaining([slugs.iphone15, slugs.iphone14, slugs.case]));
      const galax = await search('?q=galax');
      expect(galax.items[0]?.slug).toBe(slugs.galaxy);
    });

    it('ranks title matches above description-only matches for sort=relevance', async () => {
      const r = await search('?q=galaxy&sort=relevance');
      expect(r.items.map((i) => i.slug)).toEqual([slugs.galaxy, slugs.charger]);
      expect(r.didYouMean).toBeNull();
    });

    it('supports websearch syntax: exclusions and multi-word queries', async () => {
      const r = await search('?q=iphone -case&pageSize=100');
      expect(r.items.map((i) => i.slug)).not.toContain(slugs.case);
      expect(r.items.map((i) => i.slug)).toContain(slugs.iphone15);
      const pro = await search('?q=iphone 15 pro');
      expect(pro.items[0]?.slug).toBe(slugs.iphone15);
    });

    it('matches brand names and stemmed description words', async () => {
      const brand = await search('?q=samsung');
      expect(brand.items.map((i) => i.slug)).toEqual([slugs.galaxy]);
      const stem = await search('?q=charging');
      expect(stem.items.map((i) => i.slug)).toContain(slugs.charger);
    });

    it('falls back to trigram similarity for typos and suggests a correction', async () => {
      const r = await search('?q=samsng');
      expect(r.items.map((i) => i.slug)).toContain(slugs.galaxy);
      expect(r.didYouMean).toBe('samsung');
      const shoes = await search('?q=runnin shoees');
      expect(shoes.items[0]?.slug).toBe(slugs.shoes);
    });

    it('returns an empty result (not an error) for nonsense and treats symbol-only input as a listing', async () => {
      const none = await search('?q=zzqxv');
      expect(none.total).toBe(0);
      expect(none.items).toEqual([]);
      const symbols = await search('?q=!!!&pageSize=100');
      expect(symbols.total).toBe(PUBLIC_KEYS.length);
    });

    it('treats hostile input as plain text (parameterised SQL)', async () => {
      const r = await get(`?q=${encodeURIComponent(`'; DROP TABLE "Product"; --`)}`).expect(200);
      expect(r.body.items).toBeDefined();
      await get(`?q=${encodeURIComponent("iph:* | !'x' & (")}`).expect(200);
      expect(await t.prisma.product.count()).toBeGreaterThan(0);
    });
  });

  describe('filters', () => {
    it('category includes the whole subtree; unknown category returns nothing', async () => {
      const fashion = await search('?category=fashion&pageSize=100');
      expect(fashion.items.map((i) => i.slug).sort()).toEqual([slugs.shoes, slugs.wallet, slugs.case].sort());
      const shoes = await search('?category=shoes');
      expect(shoes.items.map((i) => i.slug)).toEqual([slugs.shoes]);
      expect((await search('?category=does-not-exist')).total).toBe(0);
    });

    it('brand accepts one or many slugs (comma or repeated)', async () => {
      expect(titles(await search('?brand=apple&sort=price_asc'))).toEqual(['Apple iPhone 14 Smartphone', 'Apple iPhone 15 Pro 128GB']);
      expect((await search('?brand=apple,samsung')).total).toBe(3);
      expect((await search('?brand=apple&brand=nike')).total).toBe(3);
    });

    it('price range applies to the listing price (paise)', async () => {
      const r = await search('?minPrice=50000&maxPrice=1000000&sort=price_asc');
      expect(r.items.map((i) => i.slug)).toEqual([slugs.charger, slugs.shoes]);
    });

    it('rating, discount and inStock', async () => {
      expect((await search('?rating=4.5&sort=rating')).items.map((i) => i.slug)).toEqual([slugs.iphone15, slugs.galaxy]);
      const deals = await search('?discount=40&sort=discount');
      expect(deals.items.map((i) => i.slug)).toEqual([slugs.wallet, slugs.case]);
      expect(deals.items.every((i) => i.discountPercent >= 40)).toBe(true);
      const inStock = await search('?inStock=true&pageSize=100');
      expect(inStock.items.map((i) => i.slug)).not.toContain(slugs.iphone14);
      expect(inStock.total).toBe(PUBLIC_KEYS.length - 1);
      expect((await search('?inStock=false&pageSize=100')).total).toBe(PUBLIC_KEYS.length);
    });

    it('color / size match active variants case-insensitively', async () => {
      expect((await search('?color=RED')).items.map((i) => i.slug)).toEqual([slugs.shoes]);
      expect((await search('?size=9')).items.map((i) => i.slug)).toEqual([slugs.shoes]);
      expect((await search('?color=black&pageSize=100')).items.map((i) => i.slug).sort()).toEqual([slugs.iphone15, slugs.iphone14].sort());
    });

    it('seller slug restricts to one store', async () => {
      expect((await search(`?seller=${otherSellerSlug}`)).items.map((i) => i.slug)).toEqual([slugs.galaxy]);
      expect((await search(`?seller=${sellerSlug}&pageSize=100`)).total).toBe(PUBLIC_KEYS.length - 1);
    });

    it('rejects invalid query params with VALIDATION_FAILED', async () => {
      expect((await get('?sort=cheapest').expect(400)).body.code).toBe('VALIDATION_FAILED');
      await get('?pageSize=500').expect(400);
      await get('?minPrice=-5').expect(400);
    });
  });

  describe('facets', () => {
    it('computes categories/brands/colors/sizes/price for the current filter set (disjunctive brand facet)', async () => {
      const r = await search('?brand=apple');
      expect(r.total).toBe(2);
      // category facet respects the brand filter
      expect(r.facets.categories).toEqual([{ slug: 'mobiles', name: 'Mobiles', count: 2 }]);
      // brand facet ignores its own filter so shoppers can add brands
      expect(r.facets.brands).toEqual(
        expect.arrayContaining([
          { slug: 'apple', name: 'Apple', count: 2 },
          { slug: 'samsung', name: 'Samsung', count: 1 },
          { slug: 'nike', name: 'Nike', count: 1 },
        ]),
      );
      expect(r.facets.colors).toEqual(expect.arrayContaining([{ value: 'Black', count: 2 }, { value: 'Blue', count: 1 }]));
      expect(r.facets.sizes).toEqual(expect.arrayContaining([{ value: '128GB', count: 1 }, { value: '256GB', count: 1 }]));
      expect(r.facets.price).toEqual({ minPaise: 6_999_900, maxPaise: 12_999_900 });
    });

    it('price facet ignores the price filter; colour facet merges case variants', async () => {
      const r = await search('?category=fashion&maxPrice=60000');
      expect(r.items.map((i) => i.slug).sort()).toEqual([slugs.wallet, slugs.case].sort());
      expect(r.facets.price).toEqual({ minPaise: 29_900, maxPaise: 799_900 });
      const shoes = await search('?category=shoes');
      const red = shoes.facets.colors.find((c) => c.value.toLowerCase() === 'red');
      expect(red?.count).toBe(1);
    });
  });

  describe('sorting & pagination', () => {
    it('sorts by price, popularity, newest, rating and discount', async () => {
      const prices = (await search('?sort=price_asc&pageSize=100')).items.map((i) => i.pricePaise);
      expect(prices).toEqual([...prices].sort((a, b) => a - b));
      const desc = (await search('?sort=price_desc&pageSize=100')).items.map((i) => i.pricePaise);
      expect(desc).toEqual([...desc].sort((a, b) => b - a));
      expect((await search('?sort=popular')).items[0]?.slug).toBe(slugs.charger);
      expect((await search('?sort=newest')).items[0]?.slug).toBe(slugs.galaxy);
      expect((await search('?sort=rating')).items[0]?.slug).toBe(slugs.iphone15);
      expect((await search('?sort=discount')).items[0]?.slug).toBe(slugs.wallet);
    });

    it('paginates with stable totals', async () => {
      const p1 = await search('?sort=price_asc&pageSize=3&page=1');
      const p3 = await search('?sort=price_asc&pageSize=3&page=3');
      expect(p1).toMatchObject({ page: 1, pageSize: 3, total: 7, totalPages: 3 });
      expect(p3.items).toHaveLength(1);
      const beyond = await search('?sort=price_asc&pageSize=3&page=9');
      expect(beyond.items).toEqual([]);
      expect(beyond.total).toBe(7);
    });

    it('returns ProductCard items', async () => {
      const r = await search('?q=iphone 15 pro');
      expect(r.items[0]).toMatchObject({
        id: ids.iphone15,
        slug: slugs.iphone15,
        title: 'Apple iPhone 15 Pro 128GB',
        brand: { name: 'Apple', slug: 'apple' },
        pricePaise: 12_999_900,
        mrpPaise: 13_999_900,
        discountPercent: 7,
        inStock: true,
        isCodAvailable: true,
        freeDelivery: true,
        badges: expect.arrayContaining(['Bestseller', 'New']),
      });
      expect(r.items[0]!.imageUrl).toMatch(/^https:\/\/cdn\.test\//);
      expect(r.items[0]!.defaultVariantId).toBeTruthy();
    });
  });

  describe('autocomplete', () => {
    it('suggests products, categories and brands for partial input', async () => {
      const r = (await t.http().get('/api/v1/products/suggest?q=app').expect(200)).body;
      expect(r.brands).toEqual([expect.objectContaining({ name: 'Apple', slug: 'apple' })]);
      expect(r.products.length).toBeGreaterThan(0);
      expect(r.products.length).toBeLessThanOrEqual(6);
      expect(r.products[0]).toEqual({ id: expect.any(String), title: expect.stringContaining('Apple'), slug: expect.any(String), imageUrl: expect.any(String) });
      const mob = (await t.http().get('/api/v1/products/suggest?q=mob').expect(200)).body;
      expect(mob.categories).toEqual([{ name: 'Mobiles', slug: 'mobiles' }]);
      const typo = (await t.http().get('/api/v1/products/suggest?q=samsnug').expect(200)).body;
      expect(typo.products.map((p: { slug: string }) => p.slug)).toContain(slugs.galaxy);
      await t.http().get('/api/v1/products/suggest').expect(400);
    });
  });
});
