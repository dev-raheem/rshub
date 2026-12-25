import { createHash } from 'node:crypto';
import { ALL_PERMISSIONS } from '@rshub/shared';
import { AdminModule } from '../src/modules/admin/admin.module.js';
import { actor, auditRows, createOrderWithItems, customRole, type Actor } from './helpers/admin-fixtures.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createAddress, createProduct, createSeller, createUser, loginBearer, TEST_PASSWORD } from './helpers/factories.js';

describe('Admin: customers, data requests, staff & roles, audit (e2e)', () => {
  let t: TestApp;
  let superAdmin: Actor;
  let supportAgent: Actor;
  let catalogManager: Actor;
  let customerActor: Actor;
  let item: { product: { id: string; sellerId: string; categoryId: string; title: string }; variant: { id: string; sku: string; pricePaise: number; mrpPaise: number } };
  let sellerId: string;

  beforeAll(async () => {
    t = await createTestApp({ features: [AdminModule] });
    await t.reset();
    superAdmin = await actor(t.app, t.prisma, ['SUPER_ADMIN'], 'Sana Admin');
    supportAgent = await actor(t.app, t.prisma, ['SUPPORT'], 'Sunil Support');
    catalogManager = await actor(t.app, t.prisma, ['CATALOG_MANAGER'], 'Kavya Catalog');
    customerActor = await actor(t.app, t.prisma, ['CUSTOMER'], 'Chetan Customer');
    const seller = await createSeller(t.prisma);
    sellerId = seller.seller.id;
    const p = await createProduct(t.prisma, sellerId);
    item = { product: p.product, variant: p.variants[0]! };
  });
  afterAll(async () => t.close());

  describe('RBAC denial per area', () => {
    const cases: [string, string, string][] = [
      // [method path, permission, role lacking it]
      ['GET /api/v1/admin/customers', 'customers.read', 'CATALOG_MANAGER'],
      ['GET /api/v1/admin/customers/x', 'customers.read', 'CATALOG_MANAGER'],
      ['POST /api/v1/admin/customers/x/suspend', 'customers.manage', 'SUPPORT'],
      ['POST /api/v1/admin/customers/x/reactivate', 'customers.manage', 'SUPPORT'],
      ['GET /api/v1/admin/data-requests', 'customers.manage', 'SUPPORT'],
      ['POST /api/v1/admin/data-requests/x/complete', 'customers.manage', 'SUPPORT'],
      ['POST /api/v1/admin/data-requests/x/reject', 'customers.manage', 'SUPPORT'],
      ['GET /api/v1/admin/permissions', 'roles.manage', 'ADMIN'],
      ['GET /api/v1/admin/roles', 'roles.manage', 'ADMIN'],
      ['POST /api/v1/admin/roles', 'roles.manage', 'ADMIN'],
      ['PATCH /api/v1/admin/roles/x', 'roles.manage', 'ADMIN'],
      ['DELETE /api/v1/admin/roles/x', 'roles.manage', 'ADMIN'],
      ['GET /api/v1/admin/staff', 'roles.manage', 'ADMIN'],
      ['POST /api/v1/admin/staff', 'roles.manage', 'ADMIN'],
      ['PATCH /api/v1/admin/staff/x/roles', 'roles.manage', 'ADMIN'],
      ['GET /api/v1/admin/audit-logs', 'audit.read', 'SUPPORT'],
    ];

    it('denies a CUSTOMER and a role lacking the permission with 403 FORBIDDEN', async () => {
      const lacking: Record<string, Actor> = {
        CATALOG_MANAGER: catalogManager,
        SUPPORT: supportAgent,
        ADMIN: await actor(t.app, t.prisma, ['ADMIN']),
      };
      for (const [route, , role] of cases) {
        const [method, path] = route.split(' ') as ['GET' | 'POST' | 'PATCH' | 'DELETE', string];
        const m = method.toLowerCase() as 'get' | 'post' | 'patch' | 'delete';
        const asCustomer = await customerActor.client[m](path!).expect(403);
        expect(asCustomer.body.code).toBe('FORBIDDEN');
        const asStaff = await lacking[role]!.client[m](path!).expect(403);
        expect(asStaff.body.code, `${route} as ${role}`).toBe('FORBIDDEN');
      }
    });

    it('denies anonymous callers with 401', async () => {
      await t.http().get('/api/v1/admin/customers').expect(401);
      await t.http().get('/api/v1/admin/audit-logs').expect(401);
    });
  });

  describe('customers', () => {
    let asha: { id: string; email: string | null };

    beforeAll(async () => {
      asha = await createUser(t.prisma, { name: 'Asha Verma', email: 'asha.verma@test.rshub', phone: '+919811122233' });
      await createAddress(t.prisma, asha.id);
      await createOrderWithItems(t.prisma, { userId: asha.id, items: [{ ...item, quantity: 2 }], status: 'DELIVERED', placedAt: new Date('2026-01-05T10:00:00Z') });
      await createOrderWithItems(t.prisma, { userId: asha.id, items: [item], status: 'CANCELLED' });
      await t.prisma.supportTicket.create({ data: { userId: asha.id, subject: 'Where is my order?' } });
    });

    it('lists customers with search (name/email/phone), stats and pagination', async () => {
      const res = await supportAgent.client.get('/api/v1/admin/customers?q=asha').expect(200);
      expect(res.body).toMatchObject({ total: 1, page: 1, pageSize: 20, totalPages: 1 });
      expect(res.body.items[0]).toMatchObject({
        id: asha.id,
        name: 'Asha Verma',
        email: 'asha.verma@test.rshub',
        status: 'ACTIVE',
        orderCount: 1, // the cancelled COD order is not a revenue order
        totalSpentPaise: item.variant.pricePaise * 2,
        lastOrderAt: '2026-01-05T10:00:00.000Z',
      });
      expect((await supportAgent.client.get('/api/v1/admin/customers?q=98111').expect(200)).body.items[0].id).toBe(asha.id);
      expect((await supportAgent.client.get('/api/v1/admin/customers?q=ASHA.VERMA@').expect(200)).body.total).toBe(1);
      // staff-only accounts (no CUSTOMER role) are not customers
      const all = await supportAgent.client.get('/api/v1/admin/customers?pageSize=100').expect(200);
      expect(all.body.items.map((c: { id: string }) => c.id)).not.toContain(superAdmin.user.id);
      const page = await supportAgent.client.get('/api/v1/admin/customers?pageSize=1&page=2').expect(200);
      expect(page.body.items).toHaveLength(1);
      expect((await supportAgent.client.get('/api/v1/admin/customers?status=BANNED').expect(400)).body.code).toBe('VALIDATION_FAILED');
    });

    it('returns customer detail with addresses, recent orders and ticket/review counts', async () => {
      const res = await supportAgent.client.get(`/api/v1/admin/customers/${asha.id}`).expect(200);
      expect(res.body.addresses).toHaveLength(1);
      expect(res.body.recentOrders).toHaveLength(2);
      expect(res.body.recentOrders[0]).toMatchObject({ orderNumber: expect.any(String), status: expect.any(String), itemCount: expect.any(Number) });
      expect(res.body.counts).toEqual({ tickets: 1, openTickets: 1, reviews: 0 });
      expect(res.body.roles).toEqual(['CUSTOMER']);
      await supportAgent.client.get('/api/v1/admin/customers/does-not-exist').expect(404);
    });

    it('suspends: status SUSPENDED, every session revoked, context invalidated, email sent, audited', async () => {
      const victim = await createUser(t.prisma, { name: 'Ravi Kumar' });
      const s1 = await loginBearer(t.app, victim.email!);
      const s2 = await loginBearer(t.app, victim.email!);
      await s1.get('/api/v1/auth/me').expect(200);

      const res = await superAdmin.client.post(`/api/v1/admin/customers/${victim.id}/suspend`, { reason: 'Repeated fraudulent returns' }).expect(200);
      expect(res.body.status).toBe('SUSPENDED');
      await s1.get('/api/v1/auth/me').expect(401);
      await s2.get('/api/v1/me/addresses').expect(401);
      expect(await t.prisma.session.count({ where: { userId: victim.id, revokedAt: null } })).toBe(0);
      const login = await t.http().post('/api/v1/auth/login').set('X-Client', 'mobile').send({ identifier: victim.email, password: TEST_PASSWORD });
      expect(login.status).not.toBe(200);
      expect(t.mail.outbox.some((m) => m.to === victim.email && /suspended/i.test(m.subject))).toBe(true);
      const [log] = await auditRows(t.prisma, 'customer.suspend', victim.id);
      expect(log).toMatchObject({ actorId: superAdmin.user.id, entityType: 'User' });
      expect(log!.after).toMatchObject({ status: 'SUSPENDED', reason: 'Repeated fraudulent returns' });

      expect((await superAdmin.client.post(`/api/v1/admin/customers/${victim.id}/suspend`, { reason: 'again' }).expect(409)).body.code).toBe('INVALID_ACCOUNT_STATE');
      expect((await superAdmin.client.post(`/api/v1/admin/customers/${victim.id}/suspend`, {}).expect(400)).body.code).toBe('VALIDATION_FAILED');

      const back = await superAdmin.client.post(`/api/v1/admin/customers/${victim.id}/reactivate`).expect(200);
      expect(back.body.status).toBe('ACTIVE');
      await loginBearer(t.app, victim.email!);
      expect((await auditRows(t.prisma, 'customer.reactivate', victim.id)).length).toBe(1);
      expect((await superAdmin.client.post(`/api/v1/admin/customers/${victim.id}/reactivate`).expect(409)).body.code).toBe('INVALID_ACCOUNT_STATE');
    });

    it('cannot suspend yourself, and only a Super Admin may suspend a Super Admin', async () => {
      const self = await superAdmin.client.post(`/api/v1/admin/customers/${superAdmin.user.id}/suspend`, { reason: 'testing self' }).expect(403);
      expect(self.body.code).toBe('CANNOT_MODIFY_SELF');
      const admin = await actor(t.app, t.prisma, ['ADMIN']);
      const other = await createUser(t.prisma, { roles: ['SUPER_ADMIN'] });
      const res = await admin.client.post(`/api/v1/admin/customers/${other.id}/suspend`, { reason: 'not allowed' }).expect(403);
      expect(res.body.code).toBe('SUPER_ADMIN_REQUIRED');
      expect((await t.prisma.user.findUniqueOrThrow({ where: { id: other.id } })).status).toBe('ACTIVE');
      await superAdmin.client.post(`/api/v1/admin/customers/${other.id}/suspend`, { reason: 'Left the company' }).expect(200);
      // …and only a Super Admin may reactivate a suspended Super Admin
      const back = await admin.client.post(`/api/v1/admin/customers/${other.id}/reactivate`).expect(403);
      expect(back.body.code).toBe('SUPER_ADMIN_REQUIRED');
      expect((await t.prisma.user.findUniqueOrThrow({ where: { id: other.id } })).status).toBe('SUSPENDED');
      await superAdmin.client.post(`/api/v1/admin/customers/${other.id}/reactivate`).expect(200);
      await superAdmin.client.post(`/api/v1/admin/customers/${other.id}/suspend`, { reason: 'Left the company' }).expect(200);
    });
  });

  describe('data requests (DPDP)', () => {
    it('DELETE: anonymises the user, removes personal data, keeps orders and invoices', async () => {
      const user = await createUser(t.prisma, { name: 'Meera Iyer', phone: '+919900011122' });
      const client = await loginBearer(t.app, user.email!);
      await createAddress(t.prisma, user.id);
      const order = await createOrderWithItems(t.prisma, { userId: user.id, items: [item], status: 'DELIVERED', paymentMethod: 'RAZORPAY', paymentStatus: 'CAPTURED' });
      const shipment = await t.prisma.shipment.create({ data: { orderId: order.id, sellerId, status: 'DELIVERED' } });
      await t.prisma.invoice.create({
        data: {
          invoiceNumber: `INV-${order.id}`, shipmentId: shipment.id, orderId: order.id, sellerId, financialYear: '2026-27', sequence: 1,
          placeOfSupply: 'MH', buyerName: 'Meera Iyer', taxablePaise: 100, cgstPaise: 9, sgstPaise: 9, igstPaise: 0, totalPaise: 118,
        },
      });
      await t.prisma.deviceToken.create({ data: { userId: user.id, token: `tok-${user.id}-xxxxxxxx`, platform: 'ANDROID' } });
      await t.prisma.productView.create({ data: { userId: user.id, productId: item.product.id } });
      await t.prisma.wishlist.create({ data: { userId: user.id, items: { create: { productId: item.product.id } } } });
      await t.prisma.cart.create({ data: { userId: user.id, items: { create: { variantId: item.variant.id, quantity: 1 } } } });
      const reqRes = await client.post('/api/v1/me/data-requests', { type: 'DELETE' }).expect(201);

      const list = await superAdmin.client.get('/api/v1/admin/data-requests?status=PENDING&type=DELETE').expect(200);
      expect(list.body.items.map((r: { id: string }) => r.id)).toContain(reqRes.body.id);

      const done = await superAdmin.client.post(`/api/v1/admin/data-requests/${reqRes.body.id}/complete`).expect(200);
      expect(done.body).toMatchObject({ status: 'COMPLETED', type: 'DELETE', user: { id: user.id, name: 'Deleted user', email: null, phone: null, status: 'DELETED' } });

      const after = await t.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(after).toMatchObject({ name: 'Deleted user', email: null, phone: null, passwordHash: null, avatarUrl: null, status: 'DELETED' });
      expect(after.deletedAt).toBeInstanceOf(Date);
      expect(await t.prisma.address.count({ where: { userId: user.id } })).toBe(0);
      expect(await t.prisma.session.count({ where: { userId: user.id } })).toBe(0);
      expect(await t.prisma.deviceToken.count({ where: { userId: user.id } })).toBe(0);
      expect(await t.prisma.productView.count({ where: { userId: user.id } })).toBe(0);
      expect(await t.prisma.wishlist.count({ where: { userId: user.id } })).toBe(0);
      expect(await t.prisma.cart.count({ where: { userId: user.id } })).toBe(0);
      expect(await t.prisma.order.count({ where: { userId: user.id } })).toBe(1);
      expect(await t.prisma.orderItem.count({ where: { orderId: order.id } })).toBe(1);
      expect(await t.prisma.invoice.count({ where: { orderId: order.id } })).toBe(1);
      await client.get('/api/v1/auth/me').expect(401);
      expect((await auditRows(t.prisma, 'data_request.complete', reqRes.body.id)).length).toBe(1);

      const again = await superAdmin.client.post(`/api/v1/admin/data-requests/${reqRes.body.id}/complete`).expect(409);
      expect(again.body.code).toBe('REQUEST_ALREADY_PROCESSED');
    });

    it('DELETE is refused while orders are still in flight', async () => {
      const user = await createUser(t.prisma);
      await createOrderWithItems(t.prisma, { userId: user.id, items: [item], status: 'SHIPPED' });
      const r = await t.prisma.dataRequest.create({ data: { userId: user.id, type: 'DELETE' } });
      const res = await superAdmin.client.post(`/api/v1/admin/data-requests/${r.id}/complete`).expect(409);
      expect(res.body.code).toBe('ACTIVE_ORDERS');
      expect((await t.prisma.user.findUniqueOrThrow({ where: { id: user.id } })).status).toBe('ACTIVE');
    });

    it('EXPORT completes and notifies; reject records the note and notifies', async () => {
      const user = await createUser(t.prisma);
      const exp = await t.prisma.dataRequest.create({ data: { userId: user.id, type: 'EXPORT' } });
      const done = await superAdmin.client.post(`/api/v1/admin/data-requests/${exp.id}/complete`).expect(200);
      expect(done.body).toMatchObject({ status: 'COMPLETED', type: 'EXPORT', completedAt: expect.any(String) });
      expect((await t.prisma.user.findUniqueOrThrow({ where: { id: user.id } })).status).toBe('ACTIVE');

      const del = await t.prisma.dataRequest.create({ data: { userId: user.id, type: 'DELETE' } });
      await superAdmin.client.post(`/api/v1/admin/data-requests/${del.id}/reject`, { note: 'x' }).expect(400);
      const rej = await superAdmin.client.post(`/api/v1/admin/data-requests/${del.id}/reject`, { note: 'Unpaid COD dues pending' }).expect(200);
      expect(rej.body).toMatchObject({ status: 'REJECTED', note: 'Unpaid COD dues pending' });
      expect(await t.prisma.notification.count({ where: { userId: user.id, type: 'SYSTEM' } })).toBe(2);
      expect((await auditRows(t.prisma, 'data_request.reject', del.id)).length).toBe(1);
      await superAdmin.client.post('/api/v1/admin/data-requests/nope/complete').expect(404);
    });
  });

  describe('roles', () => {
    it('lists the permission catalogue and roles with permissions and user counts', async () => {
      const perms = await superAdmin.client.get('/api/v1/admin/permissions').expect(200);
      expect(perms.body).toHaveLength(ALL_PERMISSIONS.length);
      expect(perms.body[0]).toEqual({ key: expect.any(String), description: expect.any(String) });
      const roles = await superAdmin.client.get('/api/v1/admin/roles').expect(200);
      const sa = roles.body.find((r: { key: string }) => r.key === 'SUPER_ADMIN');
      expect(sa).toMatchObject({ isSystem: true, userCount: expect.any(Number) });
      expect(sa.permissions).toHaveLength(ALL_PERMISSIONS.length);
      expect(roles.body.find((r: { key: string }) => r.key === 'SUPPORT').userCount).toBeGreaterThanOrEqual(1);
    });

    it('creates custom roles (UPPER_SNAKE, unique) and audits', async () => {
      const res = await superAdmin.client
        .post('/api/v1/admin/roles', { key: 'CONTENT_EDITOR', name: 'Content Editor', description: 'Banners', permissions: ['cms.manage', 'catalog.read'] })
        .expect(201);
      expect(res.body).toMatchObject({ key: 'CONTENT_EDITOR', isSystem: false, userCount: 0 });
      expect(res.body.permissions.sort()).toEqual(['catalog.read', 'cms.manage']);
      expect((await superAdmin.client.post('/api/v1/admin/roles', { key: 'CONTENT_EDITOR', name: 'Dup', permissions: ['cms.manage'] }).expect(409)).body.code).toBe('ROLE_KEY_TAKEN');
      expect((await superAdmin.client.post('/api/v1/admin/roles', { key: 'SUPER_ADMIN', name: 'Dup', permissions: ['cms.manage'] }).expect(409)).body.code).toBe('ROLE_KEY_TAKEN');
      expect((await superAdmin.client.post('/api/v1/admin/roles', { key: 'content-editor', name: 'Bad', permissions: ['cms.manage'] }).expect(400)).body.code).toBe('VALIDATION_FAILED');
      expect((await superAdmin.client.post('/api/v1/admin/roles', { key: 'NO_PERMS', name: 'Bad', permissions: [] }).expect(400)).body.code).toBe('VALIDATION_FAILED');
      expect((await superAdmin.client.post('/api/v1/admin/roles', { key: 'BOGUS', name: 'Bad', permissions: ['root.all'] }).expect(400)).body.code).toBe('VALIDATION_FAILED');
      expect((await auditRows(t.prisma, 'role.create', res.body.id)).length).toBe(1);
    });

    it('prevents privilege escalation through role definitions', async () => {
      await customRole(t.prisma, 'ROLE_ADMIN_LITE', ['roles.manage', 'orders.read']);
      const lite = await actor(t.app, t.prisma, ['ROLE_ADMIN_LITE']);
      const res = await lite.client.post('/api/v1/admin/roles', { key: 'FINANCE_PLUS', name: 'Finance+', permissions: ['payouts.approve'] }).expect(403);
      expect(res.body.code).toBe('PRIVILEGE_ESCALATION');
      await lite.client.post('/api/v1/admin/roles', { key: 'ORDERS_VIEWER', name: 'Orders viewer', permissions: ['orders.read'] }).expect(201);
    });

    it('system roles: name/description only; permissions are immutable (incl. SUPER_ADMIN)', async () => {
      const roles = (await superAdmin.client.get('/api/v1/admin/roles').expect(200)).body as { id: string; key: string }[];
      const support = roles.find((r) => r.key === 'SUPPORT')!;
      const superRole = roles.find((r) => r.key === 'SUPER_ADMIN')!;
      expect((await superAdmin.client.patch(`/api/v1/admin/roles/${support.id}`, { permissions: ['orders.read'] }).expect(403)).body.code).toBe('SYSTEM_ROLE_IMMUTABLE');
      expect((await superAdmin.client.patch(`/api/v1/admin/roles/${superRole.id}`, { permissions: ['orders.read'] }).expect(403)).body.code).toBe('SYSTEM_ROLE_IMMUTABLE');
      const renamed = await superAdmin.client.patch(`/api/v1/admin/roles/${support.id}`, { name: 'Customer Care', description: 'Front-line support' }).expect(200);
      expect(renamed.body).toMatchObject({ name: 'Customer Care', description: 'Front-line support', key: 'SUPPORT' });
      expect((await superAdmin.client.delete(`/api/v1/admin/roles/${support.id}`).expect(403)).body.code).toBe('SYSTEM_ROLE_IMMUTABLE');
      await superAdmin.client.patch(`/api/v1/admin/roles/${support.id}`, {}).expect(400);
    });

    it('changing a custom role takes effect immediately for its holders', async () => {
      const role = await customRole(t.prisma, 'AUDITOR', ['audit.read']);
      const auditor = await actor(t.app, t.prisma, ['AUDITOR']);
      await auditor.client.get('/api/v1/admin/audit-logs').expect(200);
      await auditor.client.get('/api/v1/admin/customers').expect(403);
      await superAdmin.client.patch(`/api/v1/admin/roles/${role.id}`, { permissions: ['customers.read'] }).expect(200);
      await auditor.client.get('/api/v1/admin/audit-logs').expect(403);
      await auditor.client.get('/api/v1/admin/customers').expect(200);
      // in use → cannot delete; unused → 204
      expect((await superAdmin.client.delete(`/api/v1/admin/roles/${role.id}`).expect(409)).body.code).toBe('ROLE_IN_USE');
      const unused = await customRole(t.prisma, 'TEMP_ROLE', ['orders.read']);
      await superAdmin.client.delete(`/api/v1/admin/roles/${unused.id}`).expect(204);
      expect(await t.prisma.role.count({ where: { id: unused.id } })).toBe(0);
      expect((await auditRows(t.prisma, 'role.delete', unused.id)).length).toBe(1);
      await superAdmin.client.delete('/api/v1/admin/roles/unknown').expect(404);
    });
  });

  describe('staff', () => {
    it('invites a new staff member: account without password + PASSWORD_RESET token emailed as a set-password link', async () => {
      const res = await superAdmin.client.post('/api/v1/admin/staff', { email: 'New.Hire@RSHUB.in', name: 'Nisha Rao', roleKeys: ['SUPPORT'] }).expect(201);
      expect(res.body).toMatchObject({ invited: true, emailSent: true, staff: { email: 'new.hire@rshub.in', name: 'Nisha Rao', invitePending: true } });
      expect(res.body.staff.roles.map((r: { key: string }) => r.key)).toEqual(['SUPPORT']);
      const user = await t.prisma.user.findUniqueOrThrow({ where: { email: 'new.hire@rshub.in' } });
      expect(user.passwordHash).toBeNull();
      const mail = t.mail.outbox.findLast((m) => m.to === 'new.hire@rshub.in')!;
      const token = decodeURIComponent(/http:\/\/localhost:3000\/reset-password\?token=([^\s"&<]+)/.exec(mail.text)![1]!);
      const stored = await t.prisma.verificationToken.findFirstOrThrow({ where: { userId: user.id, purpose: 'PASSWORD_RESET' } });
      expect(stored.tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
      expect((await auditRows(t.prisma, 'staff.invite', user.id)).length).toBe(1);

      // the standard auth reset flow activates the account
      await t.http().post('/api/v1/auth/password/reset').send({ token, password: 'Welcome123' }).expect((r) => expect(r.status).toBeLessThan(300));
      const staff = await loginBearer(t.app, 'new.hire@rshub.in', 'Welcome123');
      await staff.get('/api/v1/admin/customers').expect(200);
    });

    it('adds staff roles to an existing account (keeps CUSTOMER) and notifies', async () => {
      const existing = await createUser(t.prisma, { name: 'Imran Shah' });
      const res = await superAdmin.client.post('/api/v1/admin/staff', { email: existing.email, roleKeys: ['CATALOG_MANAGER'] }).expect(201);
      expect(res.body).toMatchObject({ invited: false, emailSent: true });
      expect(res.body.staff.roles.map((r: { key: string }) => r.key).sort()).toEqual(['CATALOG_MANAGER', 'CUSTOMER']);
      expect(await t.prisma.notification.count({ where: { userId: existing.id } })).toBe(1);
      expect((await superAdmin.client.post('/api/v1/admin/staff', { email: 'x@rshub.in', roleKeys: ['NOPE'] }).expect(400)).body.code).toBe('UNKNOWN_ROLE');
      expect((await superAdmin.client.post('/api/v1/admin/staff', { email: 'x@rshub.in', roleKeys: ['CUSTOMER'] }).expect(400)).body.code).toBe('NOT_A_STAFF_ROLE');
    });

    it('lists staff (users with a permission-bearing role) only', async () => {
      const res = await superAdmin.client.get('/api/v1/admin/staff?pageSize=100').expect(200);
      const ids = res.body.items.map((s: { id: string }) => s.id);
      expect(ids).toEqual(expect.arrayContaining([superAdmin.user.id, supportAgent.user.id, catalogManager.user.id]));
      expect(ids).not.toContain(customerActor.user.id);
      const sa = res.body.items.find((s: { id: string }) => s.id === superAdmin.user.id);
      expect(sa.permissions).toHaveLength(ALL_PERMISSIONS.length);
      expect((await superAdmin.client.get('/api/v1/admin/staff?q=sunil').expect(200)).body.items.map((s: { id: string }) => s.id)).toEqual([supportAgent.user.id]);
    });

    it('guards: no self-modification; SUPER_ADMIN is granted/revoked only by a Super Admin; no escalation', async () => {
      const self = await superAdmin.client.patch(`/api/v1/admin/staff/${superAdmin.user.id}/roles`, { roleKeys: ['ADMIN'] }).expect(403);
      expect(self.body.code).toBe('CANNOT_MODIFY_SELF');

      await customRole(t.prisma, 'STAFF_MANAGER', [...ALL_PERMISSIONS]);
      const manager = await actor(t.app, t.prisma, ['STAFF_MANAGER'], 'Manoj Manager');
      const target = await actor(t.app, t.prisma, ['SUPPORT'], 'Tara Target');
      const grant = await manager.client.patch(`/api/v1/admin/staff/${target.user.id}/roles`, { roleKeys: ['SUPER_ADMIN'] }).expect(403);
      expect(grant.body.code).toBe('SUPER_ADMIN_REQUIRED');
      const revoke = await manager.client.patch(`/api/v1/admin/staff/${superAdmin.user.id}/roles`, { roleKeys: ['ADMIN'] }).expect(403);
      expect(revoke.body.code).toBe('SUPER_ADMIN_REQUIRED');
      const selfManager = await manager.client.patch(`/api/v1/admin/staff/${manager.user.id}/roles`, { roleKeys: [] }).expect(403);
      expect(selfManager.body.code).toBe('CANNOT_MODIFY_SELF');

      await customRole(t.prisma, 'PEOPLE_OPS', ['roles.manage', 'customers.read']);
      const ops = await actor(t.app, t.prisma, ['PEOPLE_OPS']);
      const esc = await ops.client.patch(`/api/v1/admin/staff/${target.user.id}/roles`, { roleKeys: ['FINANCE'] }).expect(403);
      expect(esc.body.code).toBe('PRIVILEGE_ESCALATION');

      // a Super Admin may appoint and later revoke another Super Admin
      await superAdmin.client.patch(`/api/v1/admin/staff/${target.user.id}/roles`, { roleKeys: ['SUPER_ADMIN'] }).expect(200);
      await target.client.get('/api/v1/admin/roles').expect(200); // context invalidated → new permissions apply at once
      const back = await superAdmin.client.patch(`/api/v1/admin/staff/${target.user.id}/roles`, { roleKeys: ['SUPPORT'] }).expect(200);
      expect(back.body.roles.map((r: { key: string }) => r.key)).toEqual(['SUPPORT']);
      await target.client.get('/api/v1/admin/roles').expect(403);
      const logs = await auditRows(t.prisma, 'staff.roles_update', target.user.id);
      expect(logs).toHaveLength(2);
      const revoked = logs.find((l) => JSON.stringify(l.after) === JSON.stringify({ roles: ['SUPPORT'] }));
      expect(revoked).toMatchObject({ actorId: superAdmin.user.id, before: { roles: ['SUPER_ADMIN'] } });
    });

    it('the last active Super Admin can never be demoted or suspended by anyone', async () => {
      // Demote every other Super Admin so `superAdmin` is the last one.
      const others = await t.prisma.user.findMany({ where: { id: { not: superAdmin.user.id }, status: 'ACTIVE', roles: { some: { role: { key: 'SUPER_ADMIN' } } } } });
      for (const o of others) await superAdmin.client.patch(`/api/v1/admin/staff/${o.id}/roles`, { roleKeys: ['ADMIN'] }).expect(200);
      expect(await t.prisma.user.count({ where: { status: 'ACTIVE', roles: { some: { role: { key: 'SUPER_ADMIN' } } } } })).toBe(1);

      // not by themselves …
      expect((await superAdmin.client.patch(`/api/v1/admin/staff/${superAdmin.user.id}/roles`, { roleKeys: [] }).expect(403)).body.code).toBe('CANNOT_MODIFY_SELF');
      expect((await superAdmin.client.post(`/api/v1/admin/customers/${superAdmin.user.id}/suspend`, { reason: 'leaving now' }).expect(403)).body.code).toBe('CANNOT_MODIFY_SELF');
      // … and not by any other role manager (only Super Admins touch Super Admins)
      await customRole(t.prisma, 'ALL_BUT_SUPER', [...ALL_PERMISSIONS]);
      const almost = await actor(t.app, t.prisma, ['ALL_BUT_SUPER']);
      expect((await almost.client.patch(`/api/v1/admin/staff/${superAdmin.user.id}/roles`, { roleKeys: [] }).expect(403)).body.code).toBe('SUPER_ADMIN_REQUIRED');
      expect((await almost.client.post(`/api/v1/admin/customers/${superAdmin.user.id}/suspend`, { reason: 'take over' }).expect(403)).body.code).toBe('SUPER_ADMIN_REQUIRED');
      const roles = (await superAdmin.client.get('/api/v1/admin/roles').expect(200)).body as { id: string; key: string }[];
      expect((await superAdmin.client.delete(`/api/v1/admin/roles/${roles.find((r) => r.key === 'SUPER_ADMIN')!.id}`).expect(403)).body.code).toBe('SYSTEM_ROLE_IMMUTABLE');
      expect(await t.prisma.user.count({ where: { status: 'ACTIVE', roles: { some: { role: { key: 'SUPER_ADMIN' } } } } })).toBe(1);
    });
  });

  describe('audit logs', () => {
    it('filters by action prefix, entity, actor and date and includes the actor', async () => {
      const res = await superAdmin.client.get('/api/v1/admin/audit-logs?action=staff.&pageSize=100').expect(200);
      expect(res.body.total).toBeGreaterThanOrEqual(3);
      expect(res.body.items.every((l: { action: string }) => l.action.startsWith('staff.'))).toBe(true);
      const withActor = res.body.items.find((l: { actor: { id: string } | null }) => l.actor?.id === superAdmin.user.id);
      expect(withActor.actor).toEqual({ id: superAdmin.user.id, name: 'Sana Admin', email: superAdmin.user.email });

      const byEntity = await superAdmin.client.get('/api/v1/admin/audit-logs?entityType=Role').expect(200);
      expect(byEntity.body.items.every((l: { entityType: string }) => l.entityType === 'Role')).toBe(true);
      const byActor = await superAdmin.client.get(`/api/v1/admin/audit-logs?actorId=${superAdmin.user.id}&pageSize=100`).expect(200);
      expect(byActor.body.items.every((l: { actor: { id: string } }) => l.actor.id === superAdmin.user.id)).toBe(true);
      const one = byActor.body.items.find((l: { entityId: string | null }) => l.entityId);
      const byId = await superAdmin.client.get(`/api/v1/admin/audit-logs?entityType=${one.entityType}&entityId=${one.entityId}`).expect(200);
      expect(byId.body.items.map((l: { id: string }) => l.id)).toContain(one.id);

      const future = await superAdmin.client.get('/api/v1/admin/audit-logs?from=2099-01-01').expect(200);
      expect(future.body.total).toBe(0);
      const past = await superAdmin.client.get('/api/v1/admin/audit-logs?to=2000-01-01').expect(200);
      expect(past.body.total).toBe(0);
      expect((await superAdmin.client.get('/api/v1/admin/audit-logs?from=yesterday').expect(400)).body.code).toBe('VALIDATION_FAILED');
    });

    it('never exposes secrets in before/after snapshots', async () => {
      const res = await superAdmin.client.get('/api/v1/admin/audit-logs?pageSize=100').expect(200);
      expect(JSON.stringify(res.body)).not.toMatch(/\$argon2/);
    });
  });
});
