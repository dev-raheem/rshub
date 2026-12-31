import type { HomePage, HomeSection } from '@rshub/shared';
import { CmsModule } from '../src/modules/cms/cms.module.js';
import { actor, auditRows, type Actor } from './helpers/admin-fixtures.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createProduct, createSeller } from './helpers/factories.js';

const DAY = 86_400_000;

describe('CMS: banners, homepage sections, /home, newsletter (e2e)', () => {
  let t: TestApp;
  let cms: Actor; // CATALOG_MANAGER holds cms.manage
  let support: Actor;
  let customer: Actor;
  const p: Record<string, string> = {};
  const brand: Record<string, string> = {};
  const cat: Record<string, string> = {};

  beforeAll(async () => {
    t = await createTestApp({ features: [CmsModule] });
    await t.reset();
    cms = await actor(t.app, t.prisma, ['CATALOG_MANAGER']);
    support = await actor(t.app, t.prisma, ['SUPPORT']);
    customer = await actor(t.app, t.prisma, ['CUSTOMER']);

    const seller = (await createSeller(t.prisma)).seller;
    const now = Date.now();
    const mk = async (key: string, o: { slug: string; price: number; mrp: number; sold: number; views: number; publishedDaysAgo: number }) => {
      const { product } = await createProduct(t.prisma, seller.id, { categorySlug: o.slug, pricePaise: o.price, mrpPaise: o.mrp, title: `Product ${key}` });
      await t.prisma.product.update({
        where: { id: product.id },
        data: { soldCount: o.sold, viewCount: o.views, publishedAt: new Date(now - o.publishedDaysAgo * DAY) },
      });
      p[key] = product.id;
    };
    await mk('A', { slug: 'mobiles', price: 6_000, mrp: 10_000, sold: 100, views: 5, publishedDaysAgo: 10 }); // 40% off
    await mk('B', { slug: 'laptops', price: 9_000, mrp: 10_000, sold: 50, views: 50, publishedDaysAgo: 5 }); // 10% off
    await mk('C', { slug: 'laptops', price: 6_500, mrp: 10_000, sold: 10, views: 500, publishedDaysAgo: 100 }); // 35% off, old
    await mk('D', { slug: 'mobiles', price: 10_000, mrp: 10_000, sold: 0, views: 0, publishedDaysAgo: 0 }); // newest
    // never public: suspended seller's product and an archived product
    const suspended = (await createSeller(t.prisma)).seller;
    const hidden = await createProduct(t.prisma, suspended.id, { pricePaise: 1_000, mrpPaise: 10_000 });
    await t.prisma.product.update({ where: { id: hidden.product.id }, data: { soldCount: 9_999, viewCount: 9_999 } });
    await t.prisma.seller.update({ where: { id: suspended.id }, data: { status: 'SUSPENDED' } });
    const archived = await createProduct(t.prisma, seller.id, { pricePaise: 1_000, mrpPaise: 10_000 });
    await t.prisma.product.update({ where: { id: archived.product.id }, data: { status: 'ARCHIVED', soldCount: 9_999 } });
    p.hidden = hidden.product.id;
    p.archived = archived.product.id;

    brand.featured = (await t.prisma.brand.create({ data: { name: 'Zenith', slug: 'zenith', isFeatured: true, logoUrl: 'https://cdn.test/z.png' } })).id;
    brand.plain = (await t.prisma.brand.create({ data: { name: 'Acme', slug: 'acme' } })).id;
    brand.inactive = (await t.prisma.brand.create({ data: { name: 'Gone', slug: 'gone', isFeatured: true, isActive: false } })).id;

    await t.prisma.category.update({ where: { slug: 'mobiles' }, data: { imageUrl: 'https://cdn.test/mobiles.webp' } });
    await t.prisma.category.update({ where: { slug: 'fashion' }, data: { imageUrl: 'https://cdn.test/fashion.webp' } });
    cat.laptops = (await t.prisma.category.findUniqueOrThrow({ where: { slug: 'laptops' } })).id;
    cat.mobiles = (await t.prisma.category.findUniqueOrThrow({ where: { slug: 'mobiles' } })).id;
    cat.fashion = (await t.prisma.category.findUniqueOrThrow({ where: { slug: 'fashion' } })).id;
  });
  afterAll(async () => t.close());

  it('RBAC: admin CMS and newsletter endpoints need cms.manage', async () => {
    const routes: ['get' | 'post' | 'patch' | 'delete', string][] = [
      ['get', '/api/v1/admin/banners'],
      ['post', '/api/v1/admin/banners'],
      ['post', '/api/v1/admin/banners/reorder'],
      ['get', '/api/v1/admin/banners/x'],
      ['patch', '/api/v1/admin/banners/x'],
      ['delete', '/api/v1/admin/banners/x'],
      ['get', '/api/v1/admin/home-sections'],
      ['post', '/api/v1/admin/home-sections'],
      ['post', '/api/v1/admin/home-sections/reorder'],
      ['patch', '/api/v1/admin/home-sections/x'],
      ['delete', '/api/v1/admin/home-sections/x'],
      ['get', '/api/v1/admin/newsletter'],
      ['get', '/api/v1/admin/newsletter/export.csv'],
    ];
    for (const [m, path] of routes) {
      expect((await customer.client[m](path).expect(403)).body.code).toBe('FORBIDDEN');
      expect((await support.client[m](path).expect(403)).body.code, `${m} ${path}`).toBe('FORBIDDEN');
    }
    await t.http().get('/api/v1/admin/banners').expect(401);
  });

  describe('banners', () => {
    const ids: Record<string, string> = {};

    it('creates banners (positions auto-increment per placement), validates URLs and schedules, audits', async () => {
      const a = await cms.client.post('/api/v1/admin/banners', { title: 'Mega Sale', imageUrl: 'https://cdn.test/hero1.webp', linkUrl: '/deals', ctaLabel: 'Shop now', bgColor: '#1E4DD8' }).expect(201);
      expect(a.body).toMatchObject({ placement: 'HOME_HERO', position: 0, isActive: true, live: true, linkUrl: '/deals' });
      const b = await cms.client.post('/api/v1/admin/banners', { title: 'New Phones', imageUrl: '/uploads/hero2.webp' }).expect(201);
      expect(b.body.position).toBe(1);
      const strip = await cms.client.post('/api/v1/admin/banners', { title: 'Free delivery', imageUrl: '/s.webp', placement: 'HOME_STRIP' }).expect(201);
      expect(strip.body.position).toBe(0);
      const future = await cms.client
        .post('/api/v1/admin/banners', { title: 'Coming soon', imageUrl: '/f.webp', startsAt: new Date(Date.now() + DAY).toISOString() })
        .expect(201);
      expect(future.body.live).toBe(false);
      const expired = await cms.client
        .post('/api/v1/admin/banners', { title: 'Old', imageUrl: '/o.webp', startsAt: new Date(Date.now() - 2 * DAY).toISOString(), endsAt: new Date(Date.now() - DAY).toISOString() })
        .expect(201);
      const inactive = await cms.client.post('/api/v1/admin/banners', { title: 'Off', imageUrl: '/x.webp', isActive: false }).expect(201);
      Object.assign(ids, { a: a.body.id, b: b.body.id, strip: strip.body.id, future: future.body.id, expired: expired.body.id, inactive: inactive.body.id });

      expect((await cms.client.post('/api/v1/admin/banners', { title: 'XSS', imageUrl: 'javascript:alert(1)' }).expect(400)).body.code).toBe('VALIDATION_FAILED');
      expect((await cms.client.post('/api/v1/admin/banners', { title: 'Bad', imageUrl: '/a', placement: 'SIDEBAR' }).expect(400)).body.code).toBe('VALIDATION_FAILED');
      await cms.client.post('/api/v1/admin/banners', { title: 'Bad', imageUrl: '/a', startsAt: '2026-05-02T00:00:00Z', endsAt: '2026-05-01T00:00:00Z' }).expect(400);
      expect((await auditRows(t.prisma, 'banner.create', a.body.id))[0]).toMatchObject({ actorId: cms.user.id, entityType: 'Banner' });
    });

    it('public GET /banners returns only active, in-schedule banners for the placement, in order', async () => {
      const hero = await t.http().get('/api/v1/banners?placement=HOME_HERO').expect(200);
      expect(hero.body.map((b: { id: string }) => b.id)).toEqual([ids.a, ids.b]);
      expect(Object.keys(hero.body[0]).sort()).toEqual(['bgColor', 'ctaLabel', 'id', 'imageUrl', 'linkUrl', 'mobileImageUrl', 'subtitle', 'title']);
      expect((await t.http().get('/api/v1/banners?placement=HOME_STRIP').expect(200)).body.map((b: { id: string }) => b.id)).toEqual([ids.strip]);
      expect((await t.http().get('/api/v1/banners').expect(200)).body).toHaveLength(2); // defaults to HOME_HERO
      await t.http().get('/api/v1/banners?placement=NOPE').expect(400);
    });

    it('lists, gets, updates (partial), reorders and deletes', async () => {
      const list = await cms.client.get('/api/v1/admin/banners?placement=HOME_HERO').expect(200);
      expect(list.body).toHaveLength(5);
      expect((await cms.client.get('/api/v1/admin/banners?active=false').expect(200)).body.map((b: { id: string }) => b.id)).toEqual([ids.inactive]);
      expect((await cms.client.get(`/api/v1/admin/banners/${ids.a}`).expect(200)).body.title).toBe('Mega Sale');

      const upd = await cms.client.patch(`/api/v1/admin/banners/${ids.a}`, { subtitle: 'Up to 70% off' }).expect(200);
      expect(upd.body).toMatchObject({ title: 'Mega Sale', subtitle: 'Up to 70% off', ctaLabel: 'Shop now', isActive: true });
      // endsAt before the stored startsAt is rejected
      await cms.client.patch(`/api/v1/admin/banners/${ids.future}`, { endsAt: new Date().toISOString() }).expect(400);
      await cms.client.patch(`/api/v1/admin/banners/${ids.a}`, {}).expect(400);

      const re = await cms.client.post('/api/v1/admin/banners/reorder', { ids: [ids.b, ids.a] }).expect(200);
      expect(re.body.map((b: { id: string; position: number }) => [b.id, b.position])).toEqual([[ids.b, 0], [ids.a, 1]]);
      expect((await t.http().get('/api/v1/banners?placement=HOME_HERO').expect(200)).body.map((b: { id: string }) => b.id)).toEqual([ids.b, ids.a]);
      expect((await cms.client.post('/api/v1/admin/banners/reorder', { ids: [ids.a, 'missing'] }).expect(404)).body.details).toEqual({ missing: ['missing'] });

      await cms.client.delete(`/api/v1/admin/banners/${ids.expired}`).expect(204);
      await cms.client.delete(`/api/v1/admin/banners/${ids.expired}`).expect(404);
      await cms.client.get(`/api/v1/admin/banners/${ids.expired}`).expect(404);
      expect((await auditRows(t.prisma, 'banner.delete', ids.expired)).length).toBe(1);
      expect((await auditRows(t.prisma, 'banner.reorder')).length).toBe(1);
      expect((await auditRows(t.prisma, 'banner.update', ids.a)).length).toBe(1);
    });
  });

  describe('homepage sections & GET /home', () => {
    const sec: Record<string, string> = {};
    const section = (home: HomePage, id: string): HomeSection | undefined => home.sections.find((s) => s.id === id);
    const productIds = (s?: HomeSection) => s?.products?.map((x) => x.id);

    it('validates config per section type and referenced ids', async () => {
      const post = (body: object) => cms.client.post('/api/v1/admin/home-sections', body);
      expect((await post({ type: 'BEST_SELLERS', title: 'x', config: { limit: 3 } }).expect(400)).body.code).toBe('VALIDATION_FAILED');
      expect((await post({ type: 'BEST_SELLERS', title: 'x', config: { limit: 30 } }).expect(400)).body.code).toBe('VALIDATION_FAILED');
      expect((await post({ type: 'FLASH_SALE', title: 'x', config: { productIds: [p.A] } }).expect(400)).body.code).toBe('VALIDATION_FAILED');
      expect((await post({ type: 'FLASH_SALE', title: 'x', config: { productIds: [p.A], endsAt: '2020-01-01T00:00:00Z' } }).expect(400)).body.code).toBe('VALIDATION_FAILED');
      expect((await post({ type: 'PRODUCT_LIST', title: 'x', config: {} }).expect(400)).body.code).toBe('VALIDATION_FAILED');
      expect((await post({ type: 'HERO_BANNERS', title: 'x', config: { productIds: [p.A] } }).expect(400)).body.code).toBe('VALIDATION_FAILED');
      expect((await post({ type: 'DEALS', title: 'x', config: { productIds: ['nope'] } }).expect(400)).body.code).toBe('INVALID_REFERENCE');
      expect((await post({ type: 'PRODUCT_LIST', title: 'x', config: { categorySlug: 'no-such-category' } }).expect(400)).body.code).toBe('INVALID_REFERENCE');
      expect((await post({ type: 'TOP_BRANDS', title: 'x', config: { brandIds: ['nope'] } }).expect(400)).body.code).toBe('INVALID_REFERENCE');
      expect((await post({ type: 'SPOTLIGHT', title: 'x' }).expect(400)).body.code).toBe('VALIDATION_FAILED');
    });

    it('creates one section of every type plus hidden ones', async () => {
      const flashEnds = new Date(Date.now() + 6 * 3_600_000).toISOString();
      const defs: [string, object][] = [
        ['hero', { type: 'HERO_BANNERS', title: 'Hero' }],
        ['strip', { type: 'PROMO_STRIP', title: 'Strip' }],
        ['deals', { type: 'DEALS', title: 'Top Deals', config: { viewAllUrl: '/deals' } }],
        ['dealsCurated', { type: 'DEALS', title: 'Curated Deals', config: { productIds: [p.D, p.B] } }],
        ['flash', { type: 'FLASH_SALE', title: 'Flash Sale', config: { productIds: [p.B, p.A, p.hidden], endsAt: flashEnds } }],
        ['flashEnded', { type: 'FLASH_SALE', title: 'Ended Flash', config: { productIds: [p.A], endsAt: flashEnds } }],
        ['best', { type: 'BEST_SELLERS', title: 'Best Sellers' }],
        ['trending', { type: 'TRENDING', title: 'Trending', config: { limit: 4 } }],
        ['newest', { type: 'NEW_ARRIVALS', title: 'New Arrivals' }],
        ['listCat', { type: 'PRODUCT_LIST', title: 'Electronics', config: { categorySlug: 'electronics' } }],
        ['listIds', { type: 'PRODUCT_LIST', title: 'Picks', config: { productIds: [p.C, p.archived] } }],
        ['brands', { type: 'TOP_BRANDS', title: 'Top Brands' }],
        ['brandsCurated', { type: 'TOP_BRANDS', title: 'Brands', config: { brandIds: [brand.plain, brand.featured, brand.inactive] } }],
        ['cats', { type: 'FEATURED_CATEGORIES', title: 'Categories' }],
        ['catsCurated', { type: 'FEATURED_CATEGORIES', title: 'Picked Categories', config: { categoryIds: [cat.laptops] } }],
        ['recommended', { type: 'RECOMMENDED', title: 'For You', config: { viewAllUrl: '/for-you' } }],
        ['recent', { type: 'RECENTLY_VIEWED', title: 'Recently Viewed' }],
        ['inactive', { type: 'BEST_SELLERS', title: 'Inactive', isActive: false }],
        ['scheduled', { type: 'NEW_ARRIVALS', title: 'Later', startsAt: new Date(Date.now() + DAY).toISOString() }],
      ];
      for (const [key, body] of defs) {
        const res = await cms.client.post('/api/v1/admin/home-sections', body).expect(201);
        sec[key] = res.body.id;
      }
      // simulate the flash sale having ended after it was configured
      const ended = await t.prisma.homepageSection.findUniqueOrThrow({ where: { id: sec.flashEnded } });
      await t.prisma.homepageSection.update({ where: { id: ended.id }, data: { config: { ...(ended.config as object), endsAt: new Date(Date.now() - 1000).toISOString() } } });
      await t.redis.deleteByPattern('cms:*');

      const list = await cms.client.get('/api/v1/admin/home-sections').expect(200);
      expect(list.body.map((s: { id: string }) => s.id)).toEqual(defs.map(([k]) => sec[k]));
      expect(list.body.map((s: { position: number }) => s.position)).toEqual(defs.map((_, i) => i));
      expect(list.body.find((s: { id: string }) => s.id === sec.scheduled).live).toBe(false);
      expect((await auditRows(t.prisma, 'home_section.create')).length).toBe(defs.length);
    });

    it('GET /home composes every section type correctly (public, no auth)', async () => {
      const res = await t.http().get('/api/v1/home').expect(200);
      const home = res.body as HomePage;
      const ids = home.sections.map((s) => s.id);
      expect(ids).not.toContain(sec.inactive);
      expect(ids).not.toContain(sec.scheduled);
      expect(ids).not.toContain(sec.flashEnded);

      const hero = section(home, sec.hero)!;
      expect(hero.banners!.map((b) => b.title)).toEqual(['New Phones', 'Mega Sale']);
      expect(hero.products).toBeUndefined();
      expect(section(home, sec.strip)!.banners!.map((b) => b.title)).toEqual(['Free delivery']);

      const deals = section(home, sec.deals)!;
      expect(productIds(deals)).toEqual([p.A, p.C]); // ≥ 30% off, by discount
      expect(deals.viewAllUrl).toBe('/deals');
      expect(deals.products![0]).toMatchObject({ id: p.A, pricePaise: 6_000, mrpPaise: 10_000, discountPercent: 40, inStock: true, freeDelivery: false });
      expect(productIds(section(home, sec.dealsCurated))).toEqual([p.D, p.B]);

      const flash = section(home, sec.flash)!;
      expect(productIds(flash)).toEqual([p.B, p.A]); // the suspended seller's product is dropped
      expect(new Date(flash.endsAt!).getTime()).toBeGreaterThan(Date.now());

      expect(productIds(section(home, sec.best))).toEqual([p.A, p.B, p.C, p.D]);
      // viewed & published in the last 60 days first (B 50 views, A 5 views), then best-seller fallback
      expect(productIds(section(home, sec.trending))).toEqual([p.B, p.A, p.C, p.D]);
      expect(productIds(section(home, sec.newest))).toEqual([p.D, p.B, p.A, p.C]);
      expect(productIds(section(home, sec.listCat))).toEqual([p.B, p.C]); // electronics subtree (laptops)
      expect(productIds(section(home, sec.listIds))).toEqual([p.C]); // archived product dropped

      expect(section(home, sec.brands)!.brands).toEqual([{ id: brand.featured, name: 'Zenith', slug: 'zenith', logoUrl: 'https://cdn.test/z.png' }]);
      expect(section(home, sec.brandsCurated)!.brands!.map((b) => b.id)).toEqual([brand.plain, brand.featured]);
      expect(section(home, sec.cats)!.categories!.map((c) => c.slug)).toEqual(['mobiles', 'fashion']);
      expect(section(home, sec.catsCurated)!.categories).toEqual([{ id: cat.laptops, name: 'Laptops', slug: 'laptops', imageUrl: null }]);

      for (const key of ['recommended', 'recent']) {
        const s = section(home, sec[key]!)!;
        expect(s).toBeDefined();
        expect(s.products).toBeUndefined();
      }
      expect(section(home, sec.recommended)!.viewAllUrl).toBe('/for-you');
      // sections are in position order
      const positions = home.sections.map((s) => ids.indexOf(s.id));
      expect(positions).toEqual([...positions].sort((a, b) => a - b));
      // no hidden product anywhere
      const all = JSON.stringify(home);
      expect(all).not.toContain(p.hidden);
      expect(all).not.toContain(p.archived);
    });

    it('caches /home for 60 s and invalidates on any CMS change', async () => {
      expect(await t.redis.getJson('cms:home')).not.toBeNull();
      const ttl = await t.redis.client.ttl('cms:home');
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(60);
      // a change that bypasses the CMS API is not visible until the cache expires…
      await t.prisma.homepageSection.update({ where: { id: sec.best }, data: { title: 'Sneaky' } });
      expect(section((await t.http().get('/api/v1/home').expect(200)).body, sec.best)!.title).toBe('Best Sellers');
      // …but every admin mutation clears it
      await cms.client.patch(`/api/v1/admin/home-sections/${sec.newest}`, { title: 'Just In' }).expect(200);
      const fresh = (await t.http().get('/api/v1/home').expect(200)).body as HomePage;
      expect(section(fresh, sec.newest)!.title).toBe('Just In');
      expect(section(fresh, sec.best)!.title).toBe('Sneaky');

      await cms.client.post('/api/v1/admin/banners', { title: 'Brand new hero', imageUrl: '/n.webp' }).expect(201);
      expect(section((await t.http().get('/api/v1/home').expect(200)).body, sec.hero)!.banners!.map((b: { title: string }) => b.title)).toContain('Brand new hero');

      await cms.client.delete(`/api/v1/admin/home-sections/${sec.strip}`).expect(204);
      expect(section((await t.http().get('/api/v1/home').expect(200)).body, sec.strip)).toBeUndefined();
    });

    it('updates config (replaces it, validated for the type), reorders and deletes sections', async () => {
      const upd = await cms.client.patch(`/api/v1/admin/home-sections/${sec.best}`, { config: { limit: 4, categorySlug: 'mobiles' } }).expect(200);
      expect(upd.body.config).toEqual({ limit: 4, categorySlug: 'mobiles' });
      expect(productIds(section((await t.http().get('/api/v1/home').expect(200)).body, sec.best))).toEqual([p.A, p.D]);
      await cms.client.patch(`/api/v1/admin/home-sections/${sec.best}`, { config: { brandIds: [brand.plain] } }).expect(400);
      await cms.client.patch(`/api/v1/admin/home-sections/${sec.best}`, { type: 'DEALS' }).expect(400);

      const order = [sec.recent, sec.hero, sec.best];
      const re = await cms.client.post('/api/v1/admin/home-sections/reorder', { ids: order }).expect(200);
      expect(re.body.slice(0, 3).map((s: { id: string }) => s.id)).toEqual(order);
      const home = (await t.http().get('/api/v1/home').expect(200)).body as HomePage;
      expect(home.sections.slice(0, 3).map((s) => s.id)).toEqual(order);
      await cms.client.delete('/api/v1/admin/home-sections/nope').expect(404);
      expect((await auditRows(t.prisma, 'home_section.reorder')).length).toBe(1);
    });
  });

  describe('newsletter', () => {
    it('POST /newsletter is public and idempotent; emails are normalised', async () => {
      const first = await t.http().post('/api/v1/newsletter').send({ email: '  Riya@Example.COM ', source: 'footer' }).expect(200);
      expect(first.body).toEqual({ subscribed: true });
      await t.http().post('/api/v1/newsletter').send({ email: 'riya@example.com' }).expect(200);
      const rows = await t.prisma.newsletterSubscriber.findMany();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ email: 'riya@example.com', source: 'footer', unsubscribedAt: null });
      expect((await t.http().post('/api/v1/newsletter').send({ email: 'not-an-email' }).expect(400)).body.code).toBe('VALIDATION_FAILED');
      // a previously unsubscribed address is re-subscribed
      await t.prisma.newsletterSubscriber.update({ where: { email: 'riya@example.com' }, data: { unsubscribedAt: new Date() } });
      await t.http().post('/api/v1/newsletter').send({ email: 'riya@example.com' }).expect(200);
      expect((await t.prisma.newsletterSubscriber.findUniqueOrThrow({ where: { email: 'riya@example.com' } })).unsubscribedAt).toBeNull();
    });

    it('admin lists (paginated, filterable) and exports CSV (audited)', async () => {
      await t.http().post('/api/v1/newsletter').send({ email: 'arjun@example.com' }).expect(200);
      await t.http().post('/api/v1/newsletter').send({ email: 'gone@example.com' }).expect(200);
      await t.prisma.newsletterSubscriber.update({ where: { email: 'gone@example.com' }, data: { unsubscribedAt: new Date() } });

      const list = await cms.client.get('/api/v1/admin/newsletter?pageSize=2').expect(200);
      expect(list.body).toMatchObject({ total: 3, pageSize: 2, totalPages: 2 });
      const first = list.body.items[0];
      expect(first).toEqual({
        // rows created in the same millisecond have no fixed order, so the first one may or may not be unsubscribed
        id: expect.any(String), email: expect.any(String), source: null, subscribed: expect.any(Boolean), subscribedAt: expect.any(String),
        unsubscribedAt: first.subscribed ? null : expect.any(String),
      });
      expect((await cms.client.get('/api/v1/admin/newsletter?status=unsubscribed').expect(200)).body.items.map((s: { email: string }) => s.email)).toEqual(['gone@example.com']);
      expect((await cms.client.get('/api/v1/admin/newsletter?q=ARJUN').expect(200)).body.total).toBe(1);

      const csv = await cms.client.get('/api/v1/admin/newsletter/export.csv?status=subscribed').expect(200);
      expect(csv.headers['content-type']).toMatch(/^text\/csv/);
      expect(csv.headers['content-disposition']).toMatch(/attachment; filename="rshub-newsletter-\d{4}-\d{2}-\d{2}\.csv"/);
      const lines = csv.text.trim().split('\r\n');
      expect(lines[0]).toBe('email,source,status,subscribedAt,unsubscribedAt');
      expect(lines.slice(1).map((l) => l.split(',')[0]).sort()).toEqual(['arjun@example.com', 'riya@example.com']);
      expect(csv.headers['x-total-count']).toBe('2');
      expect((await auditRows(t.prisma, 'newsletter.export'))[0]).toMatchObject({ actorId: cms.user.id });
    });
  });
});
