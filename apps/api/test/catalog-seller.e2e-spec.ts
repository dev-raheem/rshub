import { CatalogModule } from '../src/modules/catalog/catalog.module.js';
import type { BearerClient } from './helpers/clients.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { auditActions, createBrand, productPayload, sellerClient, uploadUrl } from './helpers/catalog-fixtures.js';
import { userClient } from './helpers/factories.js';

describe('Seller catalog management (e2e)', () => {
  let t: TestApp;
  let a: Awaited<ReturnType<typeof sellerClient>>;
  let b: Awaited<ReturnType<typeof sellerClient>>;
  let watchesId: string;
  let brandId: string;

  beforeAll(async () => {
    t = await createTestApp({ features: [CatalogModule] });
    await t.reset();
    a = await sellerClient(t.app, t.prisma);
    b = await sellerClient(t.app, t.prisma);
    watchesId = (await t.prisma.category.findUniqueOrThrow({ where: { slug: 'watches' } })).id;
    brandId = (await createBrand(t.prisma, 'Acme')).id;
  });
  afterAll(async () => t.close());

  async function createVia(client: BearerClient, over: Record<string, unknown> = {}) {
    const payload = productPayload(watchesId, over);
    const res = await client.post('/api/v1/seller/products', payload);
    if (res.status !== 201) throw new Error(`create failed: ${res.status} ${JSON.stringify(res.body)}`);
    return { body: res.body, payload };
  }

  /** moderation shortcut for seller-side tests (the admin flow is covered in catalog-admin) */
  const activate = (id: string) => t.prisma.product.update({ where: { id }, data: { status: 'ACTIVE', publishedAt: new Date() } });

  describe('access', () => {
    it('blocks customers and unapproved / suspended sellers', async () => {
      const { client: customer } = await userClient(t.app, t.prisma);
      expect((await customer.get('/api/v1/seller/products').expect(403)).body.code).toBe('FORBIDDEN');
      for (const status of ['PENDING_REVIEW', 'SUSPENDED'] as const) {
        const s = await sellerClient(t.app, t.prisma, status);
        const res = await s.client.get('/api/v1/seller/products').expect(403);
        expect(res.body.code).toBe('SELLER_NOT_APPROVED');
        await s.client.post('/api/v1/seller/products', productPayload(watchesId)).expect(403);
      }
      await t.http().get('/api/v1/seller/products').expect(401);
    });
  });

  describe('create', () => {
    it('creates a PENDING_REVIEW product with variants, inventory, INITIAL logs, images and denormalised fields', async () => {
      const { body, payload } = await createVia(a.client, { brandId });
      expect(body).toMatchObject({
        title: payload.title,
        status: 'PENDING_REVIEW',
        brand: { id: brandId, name: 'Acme' },
        seller: { id: a.sellerId },
        category: { id: watchesId, slug: 'watches' },
        minPricePaise: 299_900,
        mrpPaise: 499_900,
        discountPercent: 40,
        totalStock: 15,
        hsnCode: '9102',
        gstRateBps: 1800,
        countryOfOrigin: 'India',
        isCodAvailable: true,
        returnWindowDays: 7,
        specifications: payload.specifications,
      });
      expect(body.slug).toMatch(/^acme-smart-watch-[a-z0-9-]+-[a-z0-9]{8}$/);
      expect(body.variants).toHaveLength(2);
      expect(body.variants[0]).toMatchObject({ sku: payload.variants[0].sku, isDefault: true, isActive: true, stock: 12, lowStockThreshold: 5, weightGrams: 500, isLowStock: false });
      expect(body.variants[1]).toMatchObject({ isDefault: false, stock: 3, lowStockThreshold: 4, isLowStock: true });
      // image → variant mapping by SKU
      expect(body.images[1]).toMatchObject({ variantSku: payload.variants[1].sku, variantId: body.variants[1].id });
      expect(body.images[0]).toMatchObject({ alt: 'Front view', variantId: null, position: 0 });

      const logs = await t.prisma.inventoryLog.findMany({ where: { variantId: { in: body.variants.map((v: { id: string }) => v.id) } } });
      expect(logs.map((l) => [l.reason, l.delta, l.stockAfter, l.actorId]).sort()).toEqual([
        ['INITIAL', 12, 12, a.userId],
        ['INITIAL', 3, 3, a.userId],
      ].sort());
      expect(await auditActions(t.prisma, body.id)).toEqual(['catalog.product.create']);
      // not public until approved
      await t.http().get(`/api/v1/products/${body.slug}`).expect(404);
    });

    it('saveAsDraft creates a DRAFT', async () => {
      const { body } = await createVia(a.client, { saveAsDraft: true });
      expect(body.status).toBe('DRAFT');
    });

    it('validates images, category, brand, variants and SKUs', async () => {
      const post = (over: Record<string, unknown>) => a.client.post('/api/v1/seller/products', productPayload(watchesId, over));
      const foreign = await post({ images: [{ url: 'https://evil.example/x.webp' }] }).expect(400);
      expect(foreign.body.code).toBe('INVALID_IMAGE');
      const traversal = await post({ images: [{ url: `${uploadUrl('x')}/../../secret` }] }).expect(400);
      expect(traversal.body.code).toBe('INVALID_IMAGE');
      const kyc = await post({ images: [{ url: 'http://localhost:4000/media/kyc/abc.webp' }] }).expect(400);
      expect(kyc.body.code).toBe('INVALID_IMAGE');
      const badSku = await post({ images: [{ url: uploadUrl(), variantSku: 'NOPE' }] }).expect(400);
      expect(badSku.body.code).toBe('INVALID_IMAGE');

      await t.prisma.category.update({ where: { slug: 'bags' }, data: { isActive: false } });
      const bags = await t.prisma.category.findUniqueOrThrow({ where: { slug: 'bags' } });
      expect((await post({ categoryId: bags.id }).expect(400)).body.code).toBe('INVALID_CATEGORY');
      expect((await post({ categoryId: 'missing' }).expect(400)).body.code).toBe('INVALID_CATEGORY');
      expect((await post({ brandId: 'missing' }).expect(400)).body.code).toBe('INVALID_BRAND');

      const dup = productPayload(watchesId);
      dup.variants[1]!.sku = dup.variants[0]!.sku;
      dup.images = [{ url: uploadUrl() }];
      expect((await a.client.post('/api/v1/seller/products', dup).expect(400)).body.code).toBe('INVALID_VARIANTS');
      const withId = productPayload(watchesId);
      (withId.variants[0] as Record<string, unknown>).id = 'abc';
      expect((await a.client.post('/api/v1/seller/products', withId).expect(400)).body.code).toBe('INVALID_VARIANTS');

      const { payload } = await createVia(b.client);
      const taken = productPayload(watchesId);
      taken.variants[0]!.sku = payload.variants[0]!.sku;
      const res = await a.client.post('/api/v1/seller/products', taken).expect(409);
      expect(res.body).toMatchObject({ code: 'SKU_TAKEN', details: { skus: [payload.variants[0]!.sku] } });

      const noHsn = productPayload(watchesId) as Record<string, unknown>;
      delete noHsn.hsnCode;
      const v = await a.client.post('/api/v1/seller/products', noHsn).expect(400);
      expect(v.body.code).toBe('VALIDATION_FAILED');
      expect(v.body.details.map((d: { path: string }) => d.path)).toContain('hsnCode');
      const mrp = productPayload(watchesId);
      mrp.variants[0]!.mrpPaise = 100;
      await a.client.post('/api/v1/seller/products', mrp).expect(400);
    });
  });

  describe('ownership isolation', () => {
    it("seller B cannot see, edit, submit, delete or restock seller A's products (404)", async () => {
      const { body } = await createVia(a.client, { saveAsDraft: true });
      const vId = body.variants[0].id;
      await b.client.get(`/api/v1/seller/products/${body.id}`).expect(404);
      await b.client.patch(`/api/v1/seller/products/${body.id}`, { title: 'Hijacked product title' }).expect(404);
      await b.client.post(`/api/v1/seller/products/${body.id}/submit`).expect(404);
      await b.client.delete(`/api/v1/seller/products/${body.id}`).expect(404);
      await b.client.patch(`/api/v1/seller/variants/${vId}/stock`, { mode: 'set', value: 0 }).expect(404);
      await b.client.patch(`/api/v1/seller/variants/${vId}/price`, { pricePaise: 100, mrpPaise: 100 }).expect(404);
      await b.client.get(`/api/v1/seller/inventory/logs?variantId=${vId}`).expect(404);
      const list = (await b.client.get('/api/v1/seller/products?pageSize=100').expect(200)).body;
      expect(list.items.every((p: { seller: { id: string } }) => p.seller.id === b.sellerId)).toBe(true);
      const inv = (await b.client.get('/api/v1/seller/inventory?pageSize=100').expect(200)).body;
      expect(inv.items.every((i: { seller: { id: string } }) => i.seller.id === b.sellerId)).toBe(true);
      // unchanged
      const fresh = await t.prisma.product.findUniqueOrThrow({ where: { id: body.id }, include: { variants: { include: { inventory: true } } } });
      expect(fresh.status).toBe('DRAFT');
      expect(fresh.title).toBe(body.title);
      expect(fresh.variants.find((v) => v.id === vId)!.inventory!.stock).toBe(12);
    });
  });

  describe('list & get', () => {
    it('lists own products (paginated, filter by status / search, archived hidden by default)', async () => {
      const s = await sellerClient(t.app, t.prisma);
      const one = await createVia(s.client, { title: 'Blue Ocean Diver Watch' });
      await createVia(s.client, { saveAsDraft: true });
      const gone = await createVia(s.client);
      await s.client.delete(`/api/v1/seller/products/${gone.body.id}`).expect(204);
      const all = (await s.client.get('/api/v1/seller/products').expect(200)).body;
      expect(all).toMatchObject({ total: 2, page: 1, pageSize: 20, totalPages: 1 });
      expect(all.items[0].variants[0]).toHaveProperty('stock');
      expect((await s.client.get('/api/v1/seller/products?status=DRAFT').expect(200)).body.total).toBe(1);
      expect((await s.client.get('/api/v1/seller/products?status=ARCHIVED').expect(200)).body.items[0].id).toBe(gone.body.id);
      const found = (await s.client.get('/api/v1/seller/products?q=ocean').expect(200)).body;
      expect(found.items.map((p: { id: string }) => p.id)).toEqual([one.body.id]);
      const bySku = (await s.client.get(`/api/v1/seller/products?q=${one.payload.variants[1]!.sku.toLowerCase()}`).expect(200)).body;
      expect(bySku.total).toBe(1);
      const detail = (await s.client.get(`/api/v1/seller/products/${one.body.id}`).expect(200)).body;
      expect(detail).toMatchObject({ id: one.body.id, description: one.payload.description, images: expect.any(Array), searchKeywords: [] });
      await s.client.get('/api/v1/seller/products?status=LIVE').expect(400);
    });
  });

  describe('update', () => {
    it('price/stock-only edits keep an ACTIVE product live; stock goes through InventoryService', async () => {
      const { body, payload } = await createVia(a.client);
      await activate(body.id);
      const variants = payload.variants.map((v, i) => ({ ...v, pricePaise: v.pricePaise - 10_000, stock: i === 0 ? 20 : v.stock }));
      const res = await a.client.patch(`/api/v1/seller/products/${body.id}`, { variants }).expect(200);
      expect(res.body.status).toBe('ACTIVE');
      expect(res.body.minPricePaise).toBe(289_900);
      expect(res.body.variants[0].stock).toBe(20);
      expect(res.body.totalStock).toBe(23);
      const log = await t.prisma.inventoryLog.findFirstOrThrow({ where: { variantId: body.variants[0].id, reason: 'ADJUSTMENT' } });
      expect(log).toMatchObject({ delta: 8, stockAfter: 20, actorId: a.userId, note: 'Updated from product edit' });
      expect(await auditActions(t.prisma, body.id)).toEqual(['catalog.product.create', 'catalog.product.update']);
      expect(await auditActions(t.prisma, body.variants[0].id)).toEqual(['catalog.variant.stock_adjust']);
      // public page reflects the new price immediately
      const pub = (await t.http().get(`/api/v1/products/${body.slug}`).expect(200)).body;
      expect(pub.pricePaise).toBe(289_900);
    });

    it('content edits (title, images, new variant) send an ACTIVE product back to PENDING_REVIEW', async () => {
      const { body, payload } = await createVia(a.client);
      await activate(body.id);
      const r1 = await a.client.patch(`/api/v1/seller/products/${body.id}`, { title: 'Acme Smart Watch Series 2' }).expect(200);
      expect(r1.body.status).toBe('PENDING_REVIEW');
      await t.http().get(`/api/v1/products/${body.slug}`).expect(404);

      await activate(body.id);
      const keepImages = body.images.map((i: { url: string; alt: string | null; variantSku: string | null }) => ({
        url: i.url,
        ...(i.alt ? { alt: i.alt } : {}),
        ...(i.variantSku ? { variantSku: i.variantSku } : {}),
      }));
      // re-sending identical content does not trigger review
      const same = await a.client.patch(`/api/v1/seller/products/${body.id}`, { images: keepImages, description: payload.description, isCodAvailable: false }).expect(200);
      expect(same.body.status).toBe('ACTIVE');
      expect(same.body.isCodAvailable).toBe(false);
      const r2 = await a.client.patch(`/api/v1/seller/products/${body.id}`, { images: [...keepImages, { url: uploadUrl() }] }).expect(200);
      expect(r2.body.status).toBe('PENDING_REVIEW');
      expect(r2.body.images).toHaveLength(3);

      await activate(body.id);
      const r3 = await a.client
        .patch(`/api/v1/seller/products/${body.id}`, {
          variants: [...payload.variants, { sku: `${payload.variants[0]!.sku}-XL`, color: 'Black', size: 'XL', pricePaise: 309_900, mrpPaise: 499_900, stock: 2 }],
        })
        .expect(200);
      expect(r3.body.status).toBe('PENDING_REVIEW');
      expect(r3.body.variants).toHaveLength(3);
      const newV = r3.body.variants[2];
      const initial = await t.prisma.inventoryLog.findFirstOrThrow({ where: { variantId: newV.id } });
      expect(initial).toMatchObject({ reason: 'INITIAL', delta: 2 });
    });

    it('full variant upsert: match by id or SKU, rename SKU, deactivate missing, switch default', async () => {
      const { body, payload } = await createVia(a.client);
      const [v0, v1] = body.variants;
      const res = await a.client
        .patch(`/api/v1/seller/products/${body.id}`, {
          variants: [
            { ...payload.variants[1], isDefault: true },
            { ...payload.variants[0], id: v0.id, sku: `${payload.variants[0]!.sku}-R`, isActive: false },
          ],
          images: [{ url: body.images[0].url }],
        })
        .expect(200);
      const byId = new Map(res.body.variants.map((v: { id: string }) => [v.id, v]));
      expect(byId.get(v1.id)).toMatchObject({ isDefault: true, isActive: true, position: 0 });
      expect(byId.get(v0.id)).toMatchObject({ sku: `${payload.variants[0]!.sku}-R`, isActive: false, isDefault: false, position: 1 });
      expect(res.body.totalStock).toBe(3); // only active variants count
      // dropping a variant from the payload deactivates it (never deletes: orders reference variants)
      const r2 = await a.client.patch(`/api/v1/seller/products/${body.id}`, { variants: [{ ...payload.variants[1] }] }).expect(200);
      expect(r2.body.variants).toHaveLength(2);
      expect(await t.prisma.productVariant.count({ where: { productId: body.id } })).toBe(2);
      // swapping SKUs between two variants is allowed
      const r3 = await a.client
        .patch(`/api/v1/seller/products/${body.id}`, {
          variants: [
            { ...payload.variants[1], id: v1.id, sku: `${payload.variants[0]!.sku}-R` },
            { ...payload.variants[0], id: v0.id, sku: payload.variants[1]!.sku },
          ],
        })
        .expect(200);
      expect(r3.body.variants.find((v: { id: string }) => v.id === v1.id).sku).toBe(`${payload.variants[0]!.sku}-R`);
      // errors
      const unknown = await a.client.patch(`/api/v1/seller/products/${body.id}`, { variants: [{ ...payload.variants[0], id: 'not-mine' }] }).expect(400);
      expect(unknown.body.code).toBe('INVALID_VARIANTS');
      const none = await a.client.patch(`/api/v1/seller/products/${body.id}`, { variants: [{ ...payload.variants[0], isActive: false }] }).expect(400);
      expect(none.body.code).toBe('INVALID_VARIANTS');
    });

    it('keeps previously attached images valid and rejects foreign new ones', async () => {
      const { body } = await createVia(a.client);
      await t.prisma.productImage.updateMany({ where: { productId: body.id, position: 0 }, data: { url: 'https://cdn.legacy/old.webp' } });
      await a.client.patch(`/api/v1/seller/products/${body.id}`, { images: [{ url: 'https://cdn.legacy/old.webp' }] }).expect(200);
      const bad = await a.client.patch(`/api/v1/seller/products/${body.id}`, { images: [{ url: 'https://cdn.other/new.webp' }] }).expect(400);
      expect(bad.body.code).toBe('INVALID_IMAGE');
    });
  });

  describe('submit & delete', () => {
    it('DRAFT → PENDING_REVIEW via submit; invalid transitions are 409', async () => {
      const { body } = await createVia(a.client, { saveAsDraft: true });
      const res = await a.client.post(`/api/v1/seller/products/${body.id}/submit`).expect(200);
      expect(res.body.status).toBe('PENDING_REVIEW');
      const again = await a.client.post(`/api/v1/seller/products/${body.id}/submit`).expect(409);
      expect(again.body).toMatchObject({ code: 'INVALID_STATUS_TRANSITION', details: { from: 'PENDING_REVIEW', to: 'PENDING_REVIEW' } });
      await t.prisma.product.update({ where: { id: body.id }, data: { status: 'REJECTED', rejectionReason: 'Blurry images' } });
      const resubmit = await a.client.post(`/api/v1/seller/products/${body.id}/submit`).expect(200);
      expect(resubmit.body).toMatchObject({ status: 'PENDING_REVIEW', rejectionReason: null });
      expect(await auditActions(t.prisma, body.id)).toEqual(['catalog.product.create', 'catalog.product.submit', 'catalog.product.submit']);
    });

    it('DELETE archives (soft), is idempotent, and archived products cannot be edited', async () => {
      const { body } = await createVia(a.client);
      await activate(body.id);
      await a.client.delete(`/api/v1/seller/products/${body.id}`).expect(204);
      await a.client.delete(`/api/v1/seller/products/${body.id}`).expect(204);
      const row = await t.prisma.product.findUniqueOrThrow({ where: { id: body.id } });
      expect(row.status).toBe('ARCHIVED');
      expect(row.deletedAt).toBeNull();
      await t.http().get(`/api/v1/products/${body.slug}`).expect(404);
      const edit = await a.client.patch(`/api/v1/seller/products/${body.id}`, { title: 'Bring it back please' }).expect(409);
      expect(edit.body.code).toBe('PRODUCT_ARCHIVED');
      const price = await a.client.patch(`/api/v1/seller/variants/${body.variants[0].id}/price`, { pricePaise: 1000, mrpPaise: 1000 }).expect(409);
      expect(price.body.code).toBe('PRODUCT_ARCHIVED');
      await a.client.post(`/api/v1/seller/products/${body.id}/submit`).expect(409);
      expect((await auditActions(t.prisma, body.id)).filter((x) => x === 'catalog.product.archive')).toHaveLength(1);
    });
  });

  describe('stock & price', () => {
    it('adjusts stock via set/delta, never below zero, with logs and audit', async () => {
      const { body } = await createVia(a.client);
      const vId = body.variants[0].id;
      const url = `/api/v1/seller/variants/${vId}/stock`;
      expect((await a.client.patch(url, { mode: 'set', value: 5, note: 'Cycle count' }).expect(200)).body).toEqual({ variantId: vId, stock: 5, totalStock: 8 });
      const neg = await a.client.patch(url, { mode: 'delta', value: -6 }).expect(400);
      expect(neg.body.code).toBe('VALIDATION_FAILED');
      await a.client.patch(url, { mode: 'set', value: -1 }).expect(400);
      await a.client.patch(url, { mode: 'add', value: 1 }).expect(400);
      expect((await a.client.patch(url, { mode: 'delta', value: 3 }).expect(200)).body.stock).toBe(8);
      expect((await a.client.patch(url, { mode: 'delta', value: -8 }).expect(200)).body.stock).toBe(0);
      const inv = await t.prisma.inventory.findUniqueOrThrow({ where: { variantId: vId } });
      expect(inv.stock).toBe(0);
      const logs = (await a.client.get(`/api/v1/seller/inventory/logs?variantId=${vId}`).expect(200)).body;
      expect(logs.items.map((l: { reason: string; delta: number; stockAfter: number }) => [l.reason, l.delta, l.stockAfter])).toEqual([
        ['ADJUSTMENT', -8, 0],
        ['RESTOCK', 3, 8],
        ['ADJUSTMENT', -7, 5],
        ['INITIAL', 12, 12],
      ]);
      expect(logs.items[2]).toMatchObject({ note: 'Cycle count', sku: body.variants[0].sku });
      expect(await auditActions(t.prisma, vId)).toEqual(['catalog.variant.stock_adjust', 'catalog.variant.stock_adjust', 'catalog.variant.stock_adjust']);
      expect((await t.prisma.product.findUniqueOrThrow({ where: { id: body.id } })).totalStock).toBe(3);
    });

    it('updates a variant price, recomputes listing fields and never needs re-review', async () => {
      const { body } = await createVia(a.client);
      await activate(body.id);
      const vId = body.variants[1].id;
      const res = await a.client.patch(`/api/v1/seller/variants/${vId}/price`, { pricePaise: 199_900, mrpPaise: 249_900 }).expect(200);
      expect(res.body).toMatchObject({ id: vId, pricePaise: 199_900, mrpPaise: 249_900 });
      const p = await t.prisma.product.findUniqueOrThrow({ where: { id: body.id } });
      expect(p).toMatchObject({ status: 'ACTIVE', minPricePaise: 199_900, mrpPaise: 249_900, discountPercent: 20 });
      await a.client.patch(`/api/v1/seller/variants/${vId}/price`, { pricePaise: 300_000, mrpPaise: 200_000 }).expect(400);
      await a.client.patch(`/api/v1/seller/variants/${vId}/price`, { pricePaise: 50, mrpPaise: 100 }).expect(400);
      expect(await auditActions(t.prisma, vId)).toEqual(['catalog.variant.price_update']);
    });
  });

  describe('inventory', () => {
    it('lists active variants with low-stock first, supports search and lowStockOnly', async () => {
      const s = await sellerClient(t.app, t.prisma);
      const p1 = await createVia(s.client, { title: 'Ocean Diver Watch' });
      const p2 = await createVia(s.client, { title: 'Field Pilot Watch' });
      await s.client.patch(`/api/v1/seller/variants/${p2.body.variants[0].id}/stock`, { mode: 'set', value: 1 }).expect(200);
      const res = (await s.client.get('/api/v1/seller/inventory').expect(200)).body;
      expect(res.total).toBe(4);
      const flags = res.items.map((i: { isLowStock: boolean }) => i.isLowStock);
      // p2's default variant (1 left), then the two blue variants (3 ≤ threshold 4), then p1's default (12)
      expect(flags).toEqual([true, true, true, false]);
      expect(res.items[0]).toMatchObject({ variantId: p2.body.variants[0].id, stock: 1, product: { id: p2.body.id, status: 'PENDING_REVIEW' }, seller: { id: s.sellerId } });
      expect(res.items[0].product.imageUrl).toMatch(/^http:\/\/localhost:4000\/media\/product\//);
      const low = (await s.client.get('/api/v1/seller/inventory?lowStockOnly=true').expect(200)).body;
      expect(low.total).toBe(3);
      const q = (await s.client.get('/api/v1/seller/inventory?q=ocean').expect(200)).body;
      expect(q.items.every((i: { product: { id: string } }) => i.product.id === p1.body.id)).toBe(true);
      const all = (await s.client.get('/api/v1/seller/inventory/logs').expect(200)).body;
      expect(all.total).toBe(5); // 4 INITIAL + 1 ADJUSTMENT
    });
  });
});
