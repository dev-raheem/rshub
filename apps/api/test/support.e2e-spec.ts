import { SupportModule } from '../src/modules/support/support.module.js';
import { actor, auditRows, createOrderWithItems, customRole, type Actor } from './helpers/admin-fixtures.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createProduct, createSeller } from './helpers/factories.js';

describe('Support tickets: ownership, staff replies, triage & notifications (e2e)', () => {
  let t: TestApp;
  let agent: Actor; // SUPPORT holds support.manage
  let agent2: Actor;
  let finance: Actor; // FINANCE lacks support.manage
  let noPerm: Actor; // custom role lacking support.manage
  let asha: Actor;
  let ravi: Actor;
  let ashaOrder: { id: string; orderNumber: string };
  let raviOrder: { id: string };
  let ticketId: string;

  beforeAll(async () => {
    t = await createTestApp({ features: [SupportModule] });
    await t.reset();
    agent = await actor(t.app, t.prisma, ['SUPPORT'], 'Sunita Agent');
    agent2 = await actor(t.app, t.prisma, ['SUPPORT'], 'Second Agent');
    finance = await actor(t.app, t.prisma, ['FINANCE']);
    await customRole(t.prisma, 'REVIEWS_ONLY', ['reviews.moderate']);
    noPerm = await actor(t.app, t.prisma, ['REVIEWS_ONLY']);
    asha = await actor(t.app, t.prisma, ['CUSTOMER'], 'Asha Verma');
    ravi = await actor(t.app, t.prisma, ['CUSTOMER'], 'Ravi Kumar');

    const seller = (await createSeller(t.prisma)).seller;
    const f = await createProduct(t.prisma, seller.id);
    const item = { product: f.product, variant: f.variants[0]! };
    ashaOrder = await createOrderWithItems(t.prisma, { userId: asha.user.id, items: [item] });
    raviOrder = await createOrderWithItems(t.prisma, { userId: ravi.user.id, items: [item] });
  });
  afterAll(async () => t.close());

  describe('RBAC', () => {
    it('admin endpoints: 401 anonymous, 403 for customers, FINANCE and a custom role without support.manage', async () => {
      await t.http().get('/api/v1/admin/support/tickets').expect(401);
      for (const c of [asha.client, finance.client, noPerm.client]) {
        expect((await c.get('/api/v1/admin/support/tickets').expect(403)).body.code).toBe('FORBIDDEN');
        await c.get('/api/v1/admin/support/tickets/cxxxxxxxxxxxxxxxxxxxxxxxx').expect(403);
        await c.post('/api/v1/admin/support/tickets/cxxxxxxxxxxxxxxxxxxxxxxxx/messages', { body: 'hi' }).expect(403);
        await c.patch('/api/v1/admin/support/tickets/cxxxxxxxxxxxxxxxxxxxxxxxx', { status: 'CLOSED' }).expect(403);
      }
      await t.http().post('/api/v1/support/tickets').send({ subject: 'Help', message: 'Please help me' }).expect(401);
    });
  });

  describe('customer', () => {
    it('validates input and requires the order to belong to the customer (404 otherwise)', async () => {
      await asha.client.post('/api/v1/support/tickets', { subject: 'x', message: 'short' }).expect(400);
      expect((await asha.client.post('/api/v1/support/tickets', { subject: 'Where is my order?', message: 'It is late by a week', orderId: raviOrder.id }).expect(404)).body.code).toBe(
        'NOT_FOUND',
      );
    });

    it('creates a ticket with the first message and notifies every support.manage admin', async () => {
      const res = await asha.client
        .post('/api/v1/support/tickets', { subject: 'Where is my order?', message: 'It is late by a week', orderId: ashaOrder.id })
        .expect(201);
      expect(res.body).toMatchObject({
        subject: 'Where is my order?',
        status: 'OPEN',
        priority: 2,
        order: { id: ashaOrder.id, orderNumber: ashaOrder.orderNumber },
        messageCount: 1,
        messages: [{ body: 'It is late by a week', isStaff: false, authorName: 'Asha Verma' }],
      });
      ticketId = res.body.id;
      for (const a of [agent, agent2]) {
        expect(await t.prisma.notification.count({ where: { userId: a.user.id, type: 'SUPPORT', title: 'New support ticket' } })).toBe(1);
      }
      expect(await t.prisma.notification.count({ where: { userId: finance.user.id } })).toBe(0);
    });

    it('customers only see their own tickets (404 for others)', async () => {
      const mine = await asha.client.get('/api/v1/support/tickets').expect(200);
      expect(mine.body).toMatchObject({ total: 1, items: [{ id: ticketId, lastMessage: { body: 'It is late by a week', isStaff: false } }] });
      expect((await ravi.client.get('/api/v1/support/tickets').expect(200)).body.total).toBe(0);
      await ravi.client.get(`/api/v1/support/tickets/${ticketId}`).expect(404);
      await ravi.client.post(`/api/v1/support/tickets/${ticketId}/messages`, { body: 'Hijack' }).expect(404);
      await asha.client.get(`/api/v1/support/tickets/${ticketId}`).expect(200);
    });
  });

  describe('staff', () => {
    it('lists with filters (status, priority, assignee, search)', async () => {
      const other = await ravi.client.post('/api/v1/support/tickets', { subject: 'Refund question', message: 'When will my refund arrive?' }).expect(201);
      const all = await agent.client.get('/api/v1/admin/support/tickets').expect(200);
      expect(all.body.total).toBe(2);
      expect(all.body.items.find((x: { id: string }) => x.id === ticketId)).toMatchObject({ customer: { id: asha.user.id, name: 'Asha Verma' }, assignedTo: null });
      expect((await agent.client.get('/api/v1/admin/support/tickets?search=refund').expect(200)).body.items.map((x: { id: string }) => x.id)).toEqual([other.body.id]);
      expect((await agent.client.get(`/api/v1/admin/support/tickets?search=${ashaOrder.orderNumber}`).expect(200)).body.items.map((x: { id: string }) => x.id)).toEqual([ticketId]);
      expect((await agent.client.get('/api/v1/admin/support/tickets?search=ravi').expect(200)).body.total).toBe(1);
      expect((await agent.client.get('/api/v1/admin/support/tickets?status=OPEN&assignee=unassigned').expect(200)).body.total).toBe(2);
      expect((await agent.client.get('/api/v1/admin/support/tickets?priority=4').expect(200)).body.total).toBe(0);
      await agent.client.get('/api/v1/admin/support/tickets?status=NOPE').expect(400);
    });

    it('staff reply: isStaff message, OPEN → IN_PROGRESS, customer notified in-app and by email, audited', async () => {
      const res = await agent.client.post(`/api/v1/admin/support/tickets/${ticketId}/messages`, { body: 'Your parcel is out for delivery today.' }).expect(201);
      expect(res.body).toMatchObject({ status: 'IN_PROGRESS', messageCount: 2 });
      expect(res.body.messages[1]).toMatchObject({ isStaff: true, author: { id: agent.user.id }, body: 'Your parcel is out for delivery today.' });

      const n = await t.prisma.notification.findFirst({ where: { userId: asha.user.id, type: 'SUPPORT' } });
      expect(n).toMatchObject({ title: 'RSHUB Support replied to your ticket' });
      await vi.waitFor(() => expect(t.mail.outbox.some((m) => m.to === asha.user.email && m.subject.includes('Where is my order?'))).toBe(true));
      expect((await auditRows(t.prisma, 'support.reply', ticketId))[0]).toMatchObject({ actorId: agent.user.id });

      // customer view hides staff identity
      const view = (await asha.client.get(`/api/v1/support/tickets/${ticketId}`).expect(200)).body;
      expect(view.messages[1]).toEqual({ id: expect.any(String), body: 'Your parcel is out for delivery today.', isStaff: true, authorName: 'RSHUB Support', createdAt: expect.any(String) });
      await agent.client.post('/api/v1/admin/support/tickets/cxxxxxxxxxxxxxxxxxxxxxxxx/messages', { body: 'hi' }).expect(404);
    });

    it('PATCH: priority, assignee must be active support staff, status changes notify the customer, audited', async () => {
      expect((await agent.client.patch(`/api/v1/admin/support/tickets/${ticketId}`, { assignedToId: asha.user.id }).expect(400)).body.code).toBe('INVALID_ASSIGNEE');
      expect((await agent.client.patch(`/api/v1/admin/support/tickets/${ticketId}`, { assignedToId: finance.user.id }).expect(400)).body.code).toBe('INVALID_ASSIGNEE');
      await agent.client.patch(`/api/v1/admin/support/tickets/${ticketId}`, {}).expect(400);

      const res = await agent.client.patch(`/api/v1/admin/support/tickets/${ticketId}`, { priority: 3, assignedToId: agent2.user.id }).expect(200);
      expect(res.body).toMatchObject({ priority: 3, assignedTo: { id: agent2.user.id, name: 'Second Agent' } });
      expect(await t.prisma.notification.count({ where: { userId: agent2.user.id, title: 'Support ticket assigned to you' } })).toBe(1);
      expect((await agent2.client.get('/api/v1/admin/support/tickets?assignee=me').expect(200)).body.items.map((x: { id: string }) => x.id)).toEqual([ticketId]);

      await agent.client.patch(`/api/v1/admin/support/tickets/${ticketId}`, { status: 'RESOLVED' }).expect(200);
      expect(await t.prisma.notification.count({ where: { userId: asha.user.id, title: 'Your support ticket was resolved' } })).toBe(1);
      const audit = await auditRows(t.prisma, 'support.update', ticketId);
      expect(audit).toHaveLength(2);
      expect(audit[0]).toMatchObject({ actorId: agent.user.id, after: expect.objectContaining({ status: 'RESOLVED' }) });
    });

    it('a customer reply reopens a RESOLVED ticket and notifies the assignee; CLOSED tickets reject replies', async () => {
      const res = await asha.client.post(`/api/v1/support/tickets/${ticketId}/messages`, { body: 'Still not received it.' }).expect(201);
      expect(res.body).toMatchObject({ status: 'OPEN', messageCount: 3 });
      expect(await t.prisma.notification.count({ where: { userId: agent2.user.id, title: 'Support ticket reopened' } })).toBe(1);

      await agent.client.patch(`/api/v1/admin/support/tickets/${ticketId}`, { status: 'CLOSED' }).expect(200);
      expect((await asha.client.post(`/api/v1/support/tickets/${ticketId}/messages`, { body: 'Hello?' }).expect(409)).body.code).toBe('TICKET_CLOSED');

      const detail = await agent.client.get(`/api/v1/admin/support/tickets/${ticketId}`).expect(200);
      expect(detail.body).toMatchObject({ status: 'CLOSED', order: { id: ashaOrder.id, totalPaise: expect.any(Number) }, customer: { id: asha.user.id } });
      expect(detail.body.messages).toHaveLength(3);
    });
  });
});
