import type { AiChatResponse } from '@rshub/shared';
import { AiModule } from '../src/modules/ai/ai.module.js';
import type { TestApp } from './helpers/app.js';
import { createAiTestApp, createOrderWithItems, lastToolResults, ScriptedProvider } from './helpers/ai.js';
import { createProduct, createSeller, userClient } from './helpers/factories.js';

const CHAT = '/api/v1/ai/support/chat';

describe('AI support assistant (e2e)', () => {
  let t: TestApp;
  const fake = new ScriptedProvider();
  let alice: Awaited<ReturnType<typeof userClient>>;
  let bob: Awaited<ReturnType<typeof userClient>>;
  let aliceOrder: string;
  let aliceDelivered: string;
  let bobOrder: string;

  beforeAll(async () => {
    t = await createAiTestApp([AiModule], fake);
    await t.reset();
    const { seller } = await createSeller(t.prisma);
    const phone = await createProduct(t.prisma, seller.id, { title: 'Alice Phone X1' });
    const case_ = await createProduct(t.prisma, seller.id, { title: 'Alice Phone Case', pricePaise: 49_900, mrpPaise: 99_900 });
    const secret = await createProduct(t.prisma, seller.id, { title: 'Bob Secret Purchase' });
    alice = await userClient(t.app, t.prisma);
    bob = await userClient(t.app, t.prisma);

    const shipped = await createOrderWithItems(t.prisma, alice.user.id, [{ product: phone.product, variant: phone.variants[0]! }], { status: 'SHIPPED', orderNumber: 'RS26ALICE001', paymentMethod: 'RAZORPAY' });
    aliceOrder = shipped.orderNumber;
    const shipment = await t.prisma.shipment.create({
      data: {
        orderId: shipped.id, sellerId: seller.id, status: 'SHIPPED', courierName: 'Delhivery', awbCode: 'AWB123456789', trackingUrl: 'https://track.test/AWB123456789',
        shippedAt: new Date(), expectedDeliveryAt: new Date(Date.now() + 2 * 86_400_000),
        events: { create: [{ status: 'SHIPPED', description: 'Picked up from seller', location: 'Mumbai' }] },
      },
    });
    await t.prisma.orderItem.updateMany({ where: { orderId: shipped.id }, data: { shipmentId: shipment.id } });

    const deliveredAt = new Date(Date.now() - 2 * 86_400_000);
    const delivered = await createOrderWithItems(
      t.prisma, alice.user.id,
      [{ product: case_.product, variant: case_.variants[0]!, status: 'DELIVERED', deliveredAt }, { product: phone.product, variant: phone.variants[0]!, status: 'DELIVERED', deliveredAt, isReturnable: false }],
      { status: 'DELIVERED', orderNumber: 'RS26ALICE002', placedAt: new Date(Date.now() - 5 * 86_400_000) },
    );
    aliceDelivered = delivered.orderNumber;
    bobOrder = (await createOrderWithItems(t.prisma, bob.user.id, [{ product: secret.product, variant: secret.variants[0]! }], { orderNumber: 'RS26BOB0001' })).orderNumber;
  });
  afterAll(async () => t.close());

  it('requires a session', async () => {
    await t.http().post(CHAT).send({ message: 'hi' }).expect(401);
  });

  it("cannot read another customer's order even when the model asks for it", async () => {
    fake.script(
      {
        toolCalls: [
          { name: 'get_order_details', input: { orderNumber: bobOrder } },
          { name: 'get_return_eligibility', input: { orderNumber: bobOrder } },
          { name: 'get_my_orders', input: { limit: 10 } },
        ],
      },
      (req) => {
        const [details, eligibility, mine] = lastToolResults(req);
        expect(details!.isError).toBe(true);
        expect((details!.content as { error: string }).error).toMatch(/No order with number RS26BOB0001 was found on this customer's account/);
        expect(eligibility!.isError).toBe(true);
        const orders = (mine!.content as { orders: { orderNumber: string }[] }).orders.map((o) => o.orderNumber).sort();
        expect(orders).toEqual([aliceOrder, aliceDelivered].sort());
        expect(JSON.stringify(req.messages)).not.toContain('Bob Secret Purchase');
        return { text: "I couldn't find that order on your account. Please check the number." };
      },
    );
    const body = (await alice.client.post(CHAT, { message: `Where is order ${bobOrder}?` }).expect(200)).body as AiChatResponse;
    expect(body.reply).toMatch(/couldn't find/);
    expect(body.escalationSuggested).toBe(false);
    expect(body.products).toEqual([]);
    // also a ticket for someone else's order is refused (no ticket is created)
    fake.script(
      { toolCalls: [{ name: 'create_support_ticket', input: { subject: 'Refund', message: 'Please refund this order', orderNumber: bobOrder } }] },
      (req) => {
        expect(lastToolResults(req)[0]!.isError).toBe(true);
        return { text: 'That order is not on your account.' };
      },
    );
    await alice.client.post(CHAT, { message: 'Open a ticket for RS26BOB0001' }).expect(200);
    expect(await t.prisma.supportTicket.count()).toBe(0);
  });

  it("answers from the customer's own order: items, shipment tracking, return eligibility and policies", async () => {
    fake.script(
      {
        toolCalls: [
          { name: 'get_order_details', input: { orderNumber: `#${aliceOrder.toLowerCase()}` } },
          { name: 'get_return_eligibility', input: { orderNumber: aliceDelivered } },
          { name: 'get_policies', input: {} },
        ],
      },
      (req) => {
        const [details, eligibility, policies] = lastToolResults(req);
        const d = details!.content as { orderNumber: string; status: string; deliverTo: string; shipments: { courier: string; trackingNumber: string; trackingUrl: string; latestEvents: unknown[] }[]; items: { title: string }[] };
        expect(d.orderNumber).toBe(aliceOrder);
        expect(d.status).toBe('Shipped');
        expect(d.deliverTo).toBe('Pune 411001');
        expect(JSON.stringify(d)).not.toContain('+919876543210');
        expect(d.shipments[0]).toMatchObject({ courier: 'Delhivery', trackingNumber: 'AWB123456789', trackingUrl: 'https://track.test/AWB123456789' });
        expect(d.shipments[0]!.latestEvents).toHaveLength(1);
        const e = eligibility!.content as { items: { title: string; eligible: boolean; reason: string }[] };
        expect(e.items.find((i) => i.title === 'Alice Phone Case')!.eligible).toBe(true);
        expect(e.items.find((i) => i.title === 'Alice Phone X1')).toMatchObject({ eligible: false, reason: expect.stringMatching(/non-returnable/) });
        const p = policies!.content as { returns: { defaultWindowDays: number }; shipping: { fee: { paise: number }; freeDeliveryFrom: { paise: number } }; cashOnDelivery: { enabled: boolean }; grievanceOfficer: object };
        expect(p.returns.defaultWindowDays).toBe(7);
        expect(p.shipping.fee.paise).toBe(4_000);
        expect(p.shipping.freeDeliveryFrom.paise).toBe(49_900);
        expect(p.grievanceOfficer).toBeDefined();
        return { text: 'Your phone is on its way with Delhivery (AWB123456789). The case can be returned.' };
      },
    );
    const body = (await alice.client.post(CHAT, { message: 'Where is my phone and can I return the case?' }).expect(200)).body as AiChatResponse;
    expect(body.reply).toContain('AWB123456789');
    expect(body.escalationSuggested).toBe(false);
  });

  it('escalates to a human by creating a support ticket linked to the conversation', async () => {
    fake.script(
      { toolCalls: [{ name: 'create_support_ticket', input: { subject: 'Damaged phone case', message: 'The case arrived cracked. Customer wants a replacement.', orderNumber: aliceDelivered } }] },
      (req) => {
        const [r] = lastToolResults(req);
        expect(r!.isError).toBe(false);
        expect(r!.content).toMatchObject({ alreadyOpen: false, status: 'OPEN', reference: expect.stringMatching(/^#[A-Z0-9]{8}$/) });
        return { text: 'I have created a ticket; our support team will reply soon.' };
      },
    );
    const res = (await alice.client.post(CHAT, { message: 'My case arrived broken, I want to talk to a person' }).expect(200)).body as AiChatResponse;
    expect(res.escalationSuggested).toBe(true);

    const ticket = await t.prisma.supportTicket.findFirstOrThrow({ where: { userId: alice.user.id }, include: { messages: true, order: true } });
    expect(ticket).toMatchObject({ subject: 'Damaged phone case', status: 'OPEN', aiConversationId: res.conversationId });
    expect(ticket.order!.orderNumber).toBe(aliceDelivered);
    expect(ticket.messages).toHaveLength(1);
    expect(ticket.messages[0]).toMatchObject({ authorId: alice.user.id, isStaff: false, body: 'The case arrived cracked. Customer wants a replacement.' });

    // a second escalation in the same conversation reuses the open ticket
    fake.script(
      { toolCalls: [{ name: 'create_support_ticket', input: { subject: 'Again', message: 'Customer asks again for a human.' } }] },
      (req) => {
        expect(lastToolResults(req)[0]!.content).toMatchObject({ alreadyOpen: true, ticketId: ticket.id });
        return { text: 'Your ticket is already open.' };
      },
    );
    const again = (await alice.client.post(CHAT, { message: 'Still waiting', conversationId: res.conversationId }).expect(200)).body as AiChatResponse;
    expect(again.escalationSuggested).toBe(true);
    expect(await t.prisma.supportTicket.count({ where: { userId: alice.user.id } })).toBe(1);
  });

  it('keeps support conversations private to their owner', async () => {
    fake.script({ text: 'Hello Alice' });
    const conv = ((await alice.client.post(CHAT, { message: 'hello' }).expect(200)).body as AiChatResponse).conversationId;
    fake.script({ text: 'never' });
    await bob.client.post(CHAT, { message: 'hi', conversationId: conv }).expect(404);
    await bob.client.post('/api/v1/ai/shopping/chat', { message: 'hi', conversationId: conv }).expect(404);
    expect(fake.requests).toHaveLength(0);
  });
});
