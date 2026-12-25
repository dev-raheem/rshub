import type { CategoryNode } from '@rshub/shared';
import { CatalogModule } from '../src/modules/catalog/catalog.module.js';
import type { BearerClient } from './helpers/clients.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { auditActions, createBrand, productPayload, seedProduct, sellerClient, staffClient } from './helpers/catalog-fixtures.js';
import { userClient } from './helpers/factories.js';

describe('Admin catalog: moderation, categories, brands, inventory (e2e)', () => {
  let t: TestApp;
  let admin: BearerClient;
  let adminUserId: string;
  let seller: Awaited<ReturnType<typeof sellerClient>>;
  let watchesId: string;

  beforeAll(async () => {
    t = await createTestApp({ features: [CatalogModule] });
    await t.reset();
    const a = await staffClient(t.app, t.prisma, ['CATALOG_MANAGER']);
    admin = a.client;
    adminUserId = a.user.id;
    seller = await sellerClient(t.app, t.prisma);
    watchesId = (await t.prisma.category.findUniqueOrThrow({ where: { slug: 'watches' } })).id;
  });
  afterAll(async () => t.close());

  async function sellerCreates(over: Record<string, unknown> = {}) {
    const res = await seller.client.post('/api/v1/seller/products', productPayload(watchesId, over)).expect(201);
    return res.body as { id: string; slug: string; title: string; variants: { id: string }[] };
  }

  describe('permissions', () => {
    it('customers and sellers get 403; catalog.read alone cannot moderate or manage', async () => {
      const { client: customer } = await userClient(t.app, t.prisma);
      for (const path of ['/api/v1/admin/products', '/api/v1/admin/categories', '/api/v1/admin/brands', '/api/v1/admin/inventory/low-stock']) {
        expect((await customer.get(path).expect(403)).body.code).toBe('FORBIDDEN');
        await seller.client.get(path).expect(403);
      }
      const { client: support } = await staffClient(t.app, t.prisma, ['SUPPORT']);
      await support.get('/api/v1/admin/products').expect(200);
      const p = await sellerCreates();
      await support.get(`/api/v1/admin/products/${p.id}`).expect(200);
      await support.post(`/api/v1/admin/products/${p.id}/approve`).expect(403);
      await support.patch(`/api/v1/admin/products/${p.id}`, { title: 'Support edited title' }).expect(403);
      await support.get('/api/v1/admin/categories').expect(403);
      await support.patch(`/api/v1/admin/variants/${p.variants[0]!.id}/stock`, { mode: 'set', value: 1 }).expect(403);
    });
  });

  describe('product moderation', () => {
    it('queue → approve (publishes + notifies) → reject (unpublishes + notifies) → resubmit → re-approve', async () => {
      const p = await sellerCreates({ title: 'Moderation Test Chronograph' });
      // moderators were notified of the submission
      expect(await t.prisma.notification.count({ where: { userId: adminUserId, data: { path: ['productId'], equals: p.id } } })).toBe(1);

      const queue = (await admin.get('/api/v1/admin/products?status=PENDING_REVIEW&pageSize=100').expect(200)).body;
      expect(queue.items.map((i: { id: string }) => i.id)).toContain(p.id);

      const approved = (await admin.post(`/api/v1/admin/products/${p.id}/approve`).expect(200)).body;
      expect(approved).toMatchObject({ status: 'ACTIVE', rejectionReason: null });
      expect(approved.publishedAt).toBeTruthy();
      const firstPublishedAt = approved.publishedAt;
      const live = (await t.http().get('/api/v1/products?q=chronograph').expect(200)).body;
      expect(live.items.map((i: { id: string }) => i.id)).toEqual([p.id]);
      const note = await t.prisma.notification.findFirstOrThrow({ where: { userId: seller.userId, title: 'Product approved' } });
      expect(note).toMatchObject({ type: 'SELLER', body: expect.stringContaining('Moderation Test Chronograph') });

      const twice = await admin.post(`/api/v1/admin/products/${p.id}/approve`).expect(409);
      expect(twice.body.code).toBe('INVALID_STATUS_TRANSITION');

      await admin.post(`/api/v1/admin/products/${p.id}/reject`, { reason: 'x' }).expect(400);
      const rejected = (await admin.post(`/api/v1/admin/products/${p.id}/reject`, { reason: 'Images show a different model' }).expect(200)).body;
      expect(rejected).toMatchObject({ status: 'REJECTED', rejectionReason: 'Images show a different model' });
      expect((await t.http().get('/api/v1/products?q=chronograph').expect(200)).body.total).toBe(0);
      await t.http().get(`/api/v1/products/${p.slug}`).expect(404);
      const rejNote = await t.prisma.notification.findFirstOrThrow({ where: { userId: seller.userId, title: 'Product needs changes' } });
      expect(rejNote.body).toContain('Images show a different model');
      const sellerView = (await seller.client.get(`/api/v1/seller/products/${p.id}`).expect(200)).body;
      expect(sellerView.rejectionReason).toBe('Images show a different model');

      await seller.client.post(`/api/v1/seller/products/${p.id}/submit`).expect(200);
      const again = (await admin.post(`/api/v1/admin/products/${p.id}/approve`).expect(200)).body;
      expect(again.publishedAt).toBe(firstPublishedAt); // set only the first time
      expect(await auditActions(t.prisma, p.id)).toEqual([
        'catalog.product.create',
        'catalog.product.approve',
        'catalog.product.reject',
        'catalog.product.submit',
        'catalog.product.approve',
      ]);
      const approveLog = await t.prisma.auditLog.findFirstOrThrow({ where: { entityId: p.id, action: 'catalog.product.approve' } });
      expect(approveLog.actorId).toBe(adminUserId);
    });

    it('feature / archive, admin edits keep the product live, 404 for unknown ids', async () => {
      const p = await sellerCreates();
      await admin.post(`/api/v1/admin/products/${p.id}/approve`).expect(200);
      expect((await admin.post(`/api/v1/admin/products/${p.id}/feature`, { isFeatured: true }).expect(200)).body.isFeatured).toBe(true);
      const featured = (await admin.get('/api/v1/admin/products?featured=true').expect(200)).body;
      expect(featured.items.map((i: { id: string }) => i.id)).toEqual([p.id]);
      const edited = (await admin.patch(`/api/v1/admin/products/${p.id}`, { title: 'Admin Corrected Watch Title', metaTitle: 'SEO title' }).expect(200)).body;
      expect(edited).toMatchObject({ status: 'ACTIVE', title: 'Admin Corrected Watch Title', metaTitle: 'SEO title' });
      const badImg = await admin.patch(`/api/v1/admin/products/${p.id}`, { images: [{ url: 'https://evil.example/a.webp' }] }).expect(400);
      expect(badImg.body.code).toBe('INVALID_IMAGE');

      const archived = (await admin.post(`/api/v1/admin/products/${p.id}/archive`).expect(200)).body;
      expect(archived).toMatchObject({ status: 'ARCHIVED', isFeatured: false });
      await t.http().get(`/api/v1/products/${p.slug}`).expect(404);
      await admin.post(`/api/v1/admin/products/${p.id}/feature`, { isFeatured: true }).expect(409);
      await admin.post(`/api/v1/admin/products/${p.id}/approve`).expect(409);
      expect(await t.prisma.notification.count({ where: { userId: seller.userId, title: 'Listing archived' } })).toBe(1);
      await admin.get('/api/v1/admin/products/does-not-exist').expect(404);
      await admin.post('/api/v1/admin/products/does-not-exist/approve').expect(404);
      expect(await auditActions(t.prisma, p.id)).toEqual(
        expect.arrayContaining(['catalog.product.feature', 'catalog.product.update', 'catalog.product.archive']),
      );
    });

    it('lists all sellers with filters (status, seller, category subtree, search)', async () => {
      const other = await sellerClient(t.app, t.prisma);
      const shoes = await seedProduct(t.prisma, other.sellerId, { title: 'Admin Filter Trail Shoes', categorySlug: 'shoes' });
      const all = (await admin.get('/api/v1/admin/products?pageSize=100').expect(200)).body;
      const sellers = new Set(all.items.map((i: { seller: { id: string } }) => i.seller.id));
      expect(sellers.has(seller.sellerId) && sellers.has(other.sellerId)).toBe(true);
      const bySeller = (await admin.get(`/api/v1/admin/products?sellerId=${other.sellerId}`).expect(200)).body;
      expect(bySeller.items.map((i: { id: string }) => i.id)).toEqual([shoes.product.id]);
      const fashion = await t.prisma.category.findUniqueOrThrow({ where: { slug: 'fashion' } });
      const byCat = (await admin.get(`/api/v1/admin/products?categoryId=${fashion.id}&q=trail`).expect(200)).body;
      expect(byCat.items.map((i: { id: string }) => i.id)).toEqual([shoes.product.id]);
      const detail = (await admin.get(`/api/v1/admin/products/${shoes.product.id}`).expect(200)).body;
      expect(detail).toMatchObject({ id: shoes.product.id, seller: { id: other.sellerId, status: 'APPROVED' }, hsnCode: expect.any(String) });
    });
  });

  describe('categories', () => {
    it('creates categories with computed path/depth; slug clashes are 409', async () => {
      const root = (await admin.post('/api/v1/admin/categories', { name: 'Smart Home' }).expect(201)).body;
      expect(root).toMatchObject({ slug: 'smart-home', parentId: null, depth: 0, path: root.id, gstRateBps: 1800, productCount: 0, childCount: 0 });
      const child = (await admin.post('/api/v1/admin/categories', { name: 'Smart Bulbs', parentId: root.id, hsnCode: '8539' }).expect(201)).body;
      expect(child).toMatchObject({ parentId: root.id, depth: 1, path: `${root.id}/${child.id}`, hsnCode: '8539' });
      const dup = await admin.post('/api/v1/admin/categories', { name: 'Another', slug: 'smart-home' }).expect(409);
      expect(dup.body.code).toBe('SLUG_TAKEN');
      const badParent = await admin.post('/api/v1/admin/categories', { name: 'Orphan', parentId: 'missing' }).expect(400);
      expect(badParent.body.code).toBe('CATEGORY_INVALID_PARENT');
      await admin.post('/api/v1/admin/categories', { name: 'X' }).expect(400);
      const list = (await admin.get('/api/v1/admin/categories').expect(200)).body;
      const idx = list.findIndex((c: { id: string }) => c.id === root.id);
      expect(list[idx + 1].id).toBe(child.id); // tree order
      expect(list.find((c: { id: string }) => c.id === root.id).childCount).toBe(1);
      expect(await auditActions(t.prisma, root.id)).toEqual(['catalog.category.create']);
    });

    it('invalidates the cached public tree on change', async () => {
      const before = (await t.http().get('/api/v1/categories').expect(200)).body as CategoryNode[];
      expect(before.find((c) => c.slug === 'garden')).toBeUndefined();
      await admin.post('/api/v1/admin/categories', { name: 'Garden', sortOrder: 99 }).expect(201);
      const after = (await t.http().get('/api/v1/categories').expect(200)).body as CategoryNode[];
      expect(after.find((c) => c.slug === 'garden')).toBeDefined();
    });

    it('re-parenting recomputes path/depth for the whole subtree and forbids cycles', async () => {
      const electronics = await t.prisma.category.findUniqueOrThrow({ where: { slug: 'electronics' } });
      const laptops = await t.prisma.category.findUniqueOrThrow({ where: { slug: 'laptops' } });
      const gaming = (await admin.post('/api/v1/admin/categories', { name: 'Gaming Laptops', parentId: laptops.id }).expect(201)).body;
      expect(gaming.depth).toBe(2);
      const tech = (await admin.post('/api/v1/admin/categories', { name: 'Tech' }).expect(201)).body;
      // laptop products stay findable through the moved subtree
      const laptop = await seedProduct(t.prisma, seller.sellerId, { title: 'Reparent Test Gaming Laptop', categorySlug: gaming.slug });

      const moved = (await admin.patch(`/api/v1/admin/categories/${electronics.id}`, { parentId: tech.id }).expect(200)).body;
      expect(moved).toMatchObject({ parentId: tech.id, depth: 1, path: `${tech.id}/${electronics.id}` });
      const rows = await t.prisma.category.findMany({ where: { id: { in: [laptops.id, gaming.id] } } });
      const byId = new Map(rows.map((r) => [r.id, r]));
      expect(byId.get(laptops.id)).toMatchObject({ depth: 2, path: `${tech.id}/${electronics.id}/${laptops.id}` });
      expect(byId.get(gaming.id)).toMatchObject({ depth: 3, path: `${tech.id}/${electronics.id}/${laptops.id}/${gaming.id}` });
      const techSearch = (await t.http().get('/api/v1/products?category=tech').expect(200)).body;
      expect(techSearch.items.map((i: { id: string }) => i.id)).toContain(laptop.product.id);
      const crumbs = (await t.http().get(`/api/v1/categories/${gaming.slug}`).expect(200)).body.breadcrumbs.map((b: { slug: string }) => b.slug);
      expect(crumbs).toEqual(['tech', 'electronics', 'laptops', gaming.slug]);

      // cannot move under itself or its own descendant; depth limit enforced
      for (const parentId of [electronics.id, gaming.id]) {
        const res = await admin.patch(`/api/v1/admin/categories/${electronics.id}`, { parentId }).expect(400);
        expect(res.body.code).toBe('CATEGORY_INVALID_PARENT');
      }
      const deep = (await admin.post('/api/v1/admin/categories', { name: 'Level Five', parentId: gaming.id }).expect(201)).body;
      expect(deep.depth).toBe(4);
      const tooDeep = await admin.post('/api/v1/admin/categories', { name: 'Level Six', parentId: deep.id }).expect(400);
      expect(tooDeep.body.code).toBe('CATEGORY_INVALID_PARENT');
      const fashion = await t.prisma.category.findUniqueOrThrow({ where: { slug: 'fashion' } });
      const deepMove = await admin.patch(`/api/v1/admin/categories/${tech.id}`, { parentId: fashion.id }).expect(400);
      expect(deepMove.body.code).toBe('CATEGORY_INVALID_PARENT');

      // back to a root
      const root = (await admin.patch(`/api/v1/admin/categories/${electronics.id}`, { parentId: null, name: 'Electronics & Gadgets' }).expect(200)).body;
      expect(root).toMatchObject({ parentId: null, depth: 0, path: electronics.id, name: 'Electronics & Gadgets' });
      expect((await t.prisma.category.findUniqueOrThrow({ where: { id: gaming.id } })).path).toBe(`${electronics.id}/${laptops.id}/${gaming.id}`);
      const audit = await t.prisma.auditLog.findMany({ where: { entityId: electronics.id, action: 'catalog.category.update' } });
      expect(audit).toHaveLength(2);
    });

    it('deletes only empty categories (409 CATEGORY_NOT_EMPTY otherwise)', async () => {
      const shoes = await t.prisma.category.findUniqueOrThrow({ where: { slug: 'shoes' } });
      const withProducts = await admin.delete(`/api/v1/admin/categories/${shoes.id}`).expect(409);
      expect(withProducts.body).toMatchObject({ code: 'CATEGORY_NOT_EMPTY', details: { products: 1 } });
      const fashion = await t.prisma.category.findUniqueOrThrow({ where: { slug: 'fashion' } });
      const withChildren = await admin.delete(`/api/v1/admin/categories/${fashion.id}`).expect(409);
      expect(withChildren.body.details.children).toBeGreaterThan(0);
      const empty = (await admin.post('/api/v1/admin/categories', { name: 'Temporary Category' }).expect(201)).body;
      await admin.delete(`/api/v1/admin/categories/${empty.id}`).expect(204);
      await admin.delete(`/api/v1/admin/categories/${empty.id}`).expect(404);
      expect(await auditActions(t.prisma, empty.id)).toEqual(['catalog.category.create', 'catalog.category.delete']);
    });

    it('PATCH updates fields; deactivating hides the category publicly', async () => {
      const books = await t.prisma.category.findUniqueOrThrow({ where: { slug: 'books' } });
      const res = (await admin.patch(`/api/v1/admin/categories/${books.id}`, { isActive: false, metaTitle: 'Books online' }).expect(200)).body;
      expect(res).toMatchObject({ isActive: false, metaTitle: 'Books online', gstRateBps: 0 });
      await t.http().get('/api/v1/categories/books').expect(404);
      const slugClash = await admin.patch(`/api/v1/admin/categories/${books.id}`, { slug: 'toys' }).expect(409);
      expect(slugClash.body.code).toBe('SLUG_TAKEN');
      await admin.patch('/api/v1/admin/categories/missing', { name: 'Nope' }).expect(404);
    });
  });

  describe('brands', () => {
    it('CRUD with unique names, rename refreshes product search vectors, delete blocked while in use', async () => {
      const created = (await admin.post('/api/v1/admin/brands', { name: 'Zentrix', isFeatured: true }).expect(201)).body;
      expect(created).toMatchObject({ name: 'Zentrix', slug: 'zentrix', isFeatured: true, isActive: true, productCount: 0 });
      expect((await admin.post('/api/v1/admin/brands', { name: 'zentrix' }).expect(409)).body.code).toBe('SLUG_TAKEN');
      const p = await seedProduct(t.prisma, seller.sellerId, { title: 'Wireless Earbuds Pro', categorySlug: 'electronics', brandId: created.id });
      expect((await t.http().get('/api/v1/products?q=zentrix').expect(200)).body.items.map((i: { id: string }) => i.id)).toEqual([p.product.id]);

      const renamed = (await admin.patch(`/api/v1/admin/brands/${created.id}`, { name: 'Quorvane' }).expect(200)).body;
      expect(renamed).toMatchObject({ name: 'Quorvane', slug: 'zentrix', productCount: 1 });
      expect((await t.http().get('/api/v1/products?q=quorvane').expect(200)).body.items.map((i: { id: string }) => i.id)).toEqual([p.product.id]);
      expect((await t.http().get('/api/v1/products?q=zentrix').expect(200)).body.items.map((i: { id: string }) => i.id)).not.toContain(p.product.id);
      // public brand list cache was invalidated
      const featured = (await t.http().get('/api/v1/brands?featured=true').expect(200)).body;
      expect(featured.map((b: { name: string }) => b.name)).toContain('Quorvane');

      const inUse = await admin.delete(`/api/v1/admin/brands/${created.id}`).expect(409);
      expect(inUse.body).toMatchObject({ code: 'BRAND_IN_USE', details: { products: 1 } });
      const unused = await createBrand(t.prisma, 'Unused Brand');
      await admin.delete(`/api/v1/admin/brands/${unused.id}`).expect(204);
      const list = (await admin.get('/api/v1/admin/brands?q=quor').expect(200)).body;
      expect(list).toMatchObject({ total: 1, items: [{ id: created.id }] });
      expect((await admin.get(`/api/v1/admin/brands/${created.id}`).expect(200)).body.name).toBe('Quorvane');
      expect(await auditActions(t.prisma, created.id)).toEqual(['catalog.brand.create', 'catalog.brand.update']);
      expect(await auditActions(t.prisma, unused.id)).toEqual(['catalog.brand.delete']);
    });
  });

  describe('inventory', () => {
    it('low-stock report across sellers and admin stock adjustments (never negative)', async () => {
      const p = await seedProduct(t.prisma, seller.sellerId, { title: 'Low Stock Strap', categorySlug: 'watches', variants: [{ stock: 2, lowStockThreshold: 5 }] });
      const v = p.variants[0]!;
      const low = (await admin.get('/api/v1/admin/inventory/low-stock?pageSize=100').expect(200)).body;
      expect(low.items.every((i: { isLowStock: boolean }) => i.isLowStock)).toBe(true);
      expect(low.items.map((i: { variantId: string }) => i.variantId)).toContain(v.id);
      const bySeller = (await admin.get(`/api/v1/admin/inventory/low-stock?sellerId=${seller.sellerId}&q=strap`).expect(200)).body;
      expect(bySeller.items.map((i: { variantId: string }) => i.variantId)).toEqual([v.id]);

      const neg = await admin.patch(`/api/v1/admin/variants/${v.id}/stock`, { mode: 'delta', value: -3 }).expect(400);
      expect(neg.body.code).toBe('VALIDATION_FAILED');
      expect((await t.prisma.inventory.findUniqueOrThrow({ where: { variantId: v.id } })).stock).toBe(2);
      const res = (await admin.patch(`/api/v1/admin/variants/${v.id}/stock`, { mode: 'set', value: 40, note: 'Warehouse recount' }).expect(200)).body;
      expect(res).toEqual({ variantId: v.id, stock: 40, totalStock: 40 });
      const after = (await admin.get(`/api/v1/admin/inventory/low-stock?q=strap`).expect(200)).body;
      expect(after.total).toBe(0);
      const logs = (await admin.get(`/api/v1/admin/inventory/logs?variantId=${v.id}`).expect(200)).body;
      expect(logs.items[0]).toMatchObject({ delta: 38, stockAfter: 40, reason: 'ADJUSTMENT', note: 'Warehouse recount' });
      const audit = await t.prisma.auditLog.findFirstOrThrow({ where: { entityId: v.id, action: 'catalog.variant.stock_adjust' } });
      expect(audit).toMatchObject({ actorId: adminUserId, before: { stock: 2 } });
      await admin.patch('/api/v1/admin/variants/missing/stock', { mode: 'set', value: 1 }).expect(404);
    });
  });
});
