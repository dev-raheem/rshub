import type { DomainEventMap } from '../src/common/events/domain-events.js';
import { DomainEvents } from '../src/common/events/domain-events.js';
import { SettingsService } from '../src/common/settings/settings.service.js';
import { FulfilmentModule } from '../src/modules/fulfilment/fulfilment.module.js';
import { InvoicesModule } from '../src/modules/invoices/invoices.module.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createProduct } from './helpers/factories.js';
import {
  binaryParser,
  createFulfilmentOrder,
  fulfilmentAdmin,
  fulfilmentCustomer,
  fulfilmentSeller,
  stockOf,
} from './helpers/fulfilment.js';

type Seller = Awaited<ReturnType<typeof fulfilmentSeller>>;
type Client = Awaited<ReturnType<typeof fulfilmentCustomer>>['client'];

const API = '/api/v1';
const H = 3_600_000;

describe('Fulfilment: seller + admin order operations (e2e)', () => {
  let t: TestApp;
  let sellerA: Seller; // Maharashtra (intra-state for MH buyers)
  let sellerB: Seller; // Karnataka (inter-state for MH buyers)
  let customer: Awaited<ReturnType<typeof fulfilmentCustomer>>;
  let otherCustomer: Awaited<ReturnType<typeof fulfilmentCustomer>>;
  let support: Client; // orders.read + orders.manage
  let finance: Client; // orders.read + invoices.read, no orders.manage
  let catalog: Client; // no order permissions
  const cancelled: DomainEventMap['order.items_cancelled'][] = [];
  const delivered: DomainEventMap['shipment.delivered'][] = [];

  beforeAll(async () => {
    t = await createTestApp({ features: [FulfilmentModule, InvoicesModule] });
    await t.reset();
    const events = t.app.get(DomainEvents);
    events.on('order.items_cancelled', (p) => void cancelled.push(p));
    events.on('shipment.delivered', (p) => void delivered.push(p));
    sellerA = await fulfilmentSeller(t.app, t.prisma, { state: 'MH' });
    sellerB = await fulfilmentSeller(t.app, t.prisma, { state: 'KA', pricePaise: 590_000, gstRateBps: 1800 });
    customer = await fulfilmentCustomer(t.app, t.prisma);
    otherCustomer = await fulfilmentCustomer(t.app, t.prisma);
    support = (await fulfilmentAdmin(t.app, t.prisma, ['SUPPORT'])).client;
    finance = (await fulfilmentAdmin(t.app, t.prisma, ['FINANCE'])).client;
    catalog = (await fulfilmentAdmin(t.app, t.prisma, ['CATALOG_MANAGER'])).client;
  });
  afterAll(async () => t.close());

  describe('full manual-shipping flow for a two-seller order', () => {
    let orderId: string;
    let shipA: string;
    let shipB: string;

    beforeAll(async () => {
      const { order, shipmentIds } = await createFulfilmentOrder(t.app, t.prisma, {
        userId: customer.user.id,
        deliveryState: 'MH',
        paymentMethod: 'COD',
        shippingPaise: 4_000,
        lines: [
          { variantId: sellerA.variant.id, quantity: 2 },
          { variantId: sellerB.variant.id, quantity: 1 },
        ],
      });
      orderId = order.id;
      shipA = shipmentIds.find((s) => s.sellerId === sellerA.seller.id)!.shipmentId;
      shipB = shipmentIds.find((s) => s.sellerId === sellerB.seller.id)!.shipmentId;
    });

    it('lists only the caller’s packages with buyer, totals and SLA info', async () => {
      const res = await sellerA.client.get(`${API}/seller/orders`).expect(200);
      expect(res.body).toMatchObject({ total: 1, page: 1 });
      const row = res.body.items[0];
      expect(row).toMatchObject({
        shipmentId: shipA,
        orderId,
        status: 'CONFIRMED',
        provider: 'MANUAL',
        paymentMethod: 'COD',
        buyer: { name: 'Asha Verma', city: 'Pune', state: 'MH', pincode: '411001' },
        totals: { itemCount: 2, itemsTotalPaise: 2_360_000, netPaise: 2_360_000, taxPaise: 360_000, couponDiscountPaise: 0 },
        slaBreached: false,
      });
      expect(row.items).toHaveLength(1);
      expect(row.items[0]).toMatchObject({ sku: sellerA.variant.sku, quantity: 2, taxPaise: 360_000, gstRateBps: 1800 });
      expect(row.acceptBy).toBeTruthy();
      expect(JSON.stringify(res.body)).not.toContain(shipB);
      // search by order number
      const orderNumber = row.orderNumber as string;
      expect((await sellerA.client.get(`${API}/seller/orders?q=${orderNumber.slice(-6)}`).expect(200)).body.total).toBe(1);
      expect((await sellerA.client.get(`${API}/seller/orders?q=NOPE999`).expect(200)).body.total).toBe(0);
      expect((await sellerA.client.get(`${API}/seller/orders?status=SHIPPED`).expect(200)).body.total).toBe(0);
    });

    it('detail shows the full address, phone, events and allowed actions; other sellers get 404', async () => {
      const res = await sellerA.client.get(`${API}/seller/orders/${shipA}`).expect(200);
      expect(res.body).toMatchObject({
        shipmentId: shipA,
        shippingAddress: { name: 'Asha Verma', phone: '+919876543210', line1: '12 MG Road', line2: 'Flat 4B', landmark: 'Near City Park', state: 'MH', stateName: 'Maharashtra' },
        invoice: null,
        allowedActions: ['accept', 'cancel'],
      });
      const resB = await sellerB.client.get(`${API}/seller/orders/${shipB}`).expect(200);
      // COD collection amounts split the order shipping fee across both packages
      expect(res.body.codAmountPaise + resB.body.codAmountPaise).toBe(2_360_000 + 590_000 + 4_000);

      const foreign = await sellerB.client.get(`${API}/seller/orders/${shipA}`).expect(404);
      expect(foreign.body.code).toBe('NOT_FOUND');
      await sellerB.client.post(`${API}/seller/orders/${shipA}/accept`).expect(404);
      await sellerB.client.post(`${API}/seller/orders/${shipA}/cancel`, { reason: 'Not mine' }).expect(404);
      await sellerB.client.get(`${API}/seller/orders/${shipA}/label`).expect(404);
      // customers are not sellers
      await customer.client.get(`${API}/seller/orders`).expect(403);
    });

    it('rejects illegal transitions with 409 INVALID_STATUS_TRANSITION', async () => {
      const pack = await sellerA.client.post(`${API}/seller/orders/${shipA}/pack`, { weightGrams: 800 }).expect(409);
      expect(pack.body.code).toBe('INVALID_STATUS_TRANSITION');
      const ship = await sellerA.client.post(`${API}/seller/orders/${shipA}/ship`, { courierName: 'Delhivery', awbCode: 'DLV0001' }).expect(409);
      expect(ship.body.code).toBe('INVALID_STATUS_TRANSITION');
      const deliver = await sellerA.client.post(`${API}/seller/orders/${shipA}/status`, { to: 'DELIVERED' }).expect(409);
      expect(deliver.body.code).toBe('INVALID_STATUS_TRANSITION');
      const bad = await sellerA.client.post(`${API}/seller/orders/${shipA}/status`, { to: 'SHIPPED' }).expect(400);
      expect(bad.body.code).toBe('VALIDATION_FAILED');
    });

    it('accept → PROCESSING (once) and the counts move between tabs', async () => {
      const before = await sellerA.client.get(`${API}/seller/orders/counts`).expect(200);
      expect(before.body).toMatchObject({ total: 1, slaBreached: 0 });
      expect(before.body.counts.CONFIRMED).toBe(1);

      const res = await sellerA.client.post(`${API}/seller/orders/${shipA}/accept`).expect(200);
      expect(res.body).toMatchObject({ status: 'PROCESSING', allowedActions: ['pack', 'cancel', 'label'] });
      expect(res.body.events.map((e: { status: string }) => e.status)).toContain('PROCESSING');
      const again = await sellerA.client.post(`${API}/seller/orders/${shipA}/accept`).expect(409);
      expect(again.body.code).toBe('INVALID_STATUS_TRANSITION');

      const after = await sellerA.client.get(`${API}/seller/orders/counts`).expect(200);
      expect(after.body.counts).toMatchObject({ CONFIRMED: 0, PROCESSING: 1 });
      const order = await t.prisma.order.findUniqueOrThrow({ where: { id: orderId } });
      expect(order.status).toBe('CONFIRMED'); // seller B has not accepted yet
    });

    it('pack → PACKED issues an intra-state GST invoice with a ≤16 char number', async () => {
      await sellerA.client.post(`${API}/seller/orders/${shipA}/pack`, { weightGrams: 0 }).expect(400);
      const res = await sellerA.client.post(`${API}/seller/orders/${shipA}/pack`, { weightGrams: 800, lengthCm: 20, breadthCm: 15, heightCm: 6 }).expect(200);
      expect(res.body).toMatchObject({ status: 'PACKED', weightGrams: 800, allowedActions: ['ship', 'cancel', 'label', 'invoice'] });
      expect(res.body.packedAt).toBeTruthy();
      const inv = await t.prisma.invoice.findUniqueOrThrow({ where: { shipmentId: shipA } });
      expect(res.body.invoice).toMatchObject({ id: inv.id, invoiceNumber: inv.invoiceNumber });
      expect(inv.invoiceNumber.length).toBeLessThanOrEqual(16);
      expect(inv.invoiceNumber).toMatch(/^\d{4}-[A-Z0-9]{3,4}-\d{6}$/);
      expect(inv.invoiceNumber.endsWith('-000001')).toBe(true);
      expect(inv).toMatchObject({ sequence: 1, sellerId: sellerA.seller.id, orderId, placeOfSupply: 'Maharashtra (27)', buyerName: 'Asha Verma' });
      expect(inv).toMatchObject({ taxablePaise: 2_000_000, cgstPaise: 180_000, sgstPaise: 180_000, igstPaise: 0, totalPaise: 2_360_000 });
      const audit = await t.prisma.auditLog.findFirst({ where: { action: 'shipment.pack', entityId: shipA } });
      expect(audit?.actorId).toBe(sellerA.user.id);
      expect(audit?.after).toMatchObject({ status: 'PACKED', weightGrams: 800, invoiceNumber: inv.invoiceNumber });
    });

    it('seller B packs an inter-state (IGST) invoice with its own numbering', async () => {
      await sellerB.client.post(`${API}/seller/orders/${shipB}/accept`).expect(200);
      await sellerB.client.post(`${API}/seller/orders/${shipB}/pack`, { weightGrams: 300 }).expect(200);
      const inv = await t.prisma.invoice.findUniqueOrThrow({ where: { shipmentId: shipB } });
      expect(inv).toMatchObject({ sequence: 1, taxablePaise: 500_000, cgstPaise: 0, sgstPaise: 0, igstPaise: 90_000, totalPaise: 590_000 });
      const invA = await t.prisma.invoice.findUniqueOrThrow({ where: { shipmentId: shipA } });
      expect(inv.invoiceNumber.split('-')[1]).not.toBe(invA.invoiceNumber.split('-')[1]);
    });

    it('ship requires courier + AWB for manual shipping, then moves to SHIPPED with a tracking event', async () => {
      const missing = await sellerA.client.post(`${API}/seller/orders/${shipA}/ship`, {}).expect(400);
      expect(missing.body.code).toBe('VALIDATION_FAILED');
      await sellerA.client.post(`${API}/seller/orders/${shipA}/ship`, { courierName: 'Delhivery', awbCode: 'bad awb!' }).expect(400);
      const res = await sellerA.client
        .post(`${API}/seller/orders/${shipA}/ship`, { courierName: 'Delhivery', awbCode: 'DLV100200300', trackingUrl: 'https://www.delhivery.com/track/package/DLV100200300' })
        .expect(200);
      expect(res.body).toMatchObject({
        status: 'SHIPPED',
        provider: 'MANUAL',
        courierName: 'Delhivery',
        awbCode: 'DLV100200300',
        trackingUrl: 'https://www.delhivery.com/track/package/DLV100200300',
        allowedActions: ['mark_out_for_delivery', 'mark_delivered', 'label', 'invoice'],
      });
      const shipped = res.body.events.find((e: { status: string }) => e.status === 'SHIPPED');
      expect(shipped.description).toContain('DLV100200300');
      // same-state manual delivery promise: ~3 days
      const eta = new Date(res.body.expectedDeliveryAt).getTime() - Date.now();
      expect(eta).toBeGreaterThan(2.9 * 24 * H);
      expect(eta).toBeLessThan(3.1 * 24 * H);
    });

    it('an AWB can only be used by one shipment', async () => {
      const dup = await sellerB.client.post(`${API}/seller/orders/${shipB}/ship`, { courierName: 'Delhivery', awbCode: 'DLV100200300' }).expect(409);
      expect(dup.body.code).toBe('AWB_IN_USE');
      const s = await t.prisma.shipment.findUniqueOrThrow({ where: { id: shipB } });
      expect(s.status).toBe('PACKED');
    });

    it('serves the packing slip while in transit', async () => {
      const res = await sellerA.client.get(`${API}/seller/orders/${shipA}/label`).buffer(true).parse(binaryParser).expect(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect((res.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    });

    it('out for delivery → delivered sets commission eligibility and emits shipment.delivered', async () => {
      const ofd = await sellerA.client.post(`${API}/seller/orders/${shipA}/status`, { to: 'OUT_FOR_DELIVERY', location: 'Pune hub', note: 'With Ramesh' }).expect(200);
      expect(ofd.body.status).toBe('OUT_FOR_DELIVERY');
      const ev = ofd.body.events.find((e: { status: string }) => e.status === 'OUT_FOR_DELIVERY');
      expect(ev).toMatchObject({ location: 'Pune hub', description: 'Out for delivery — With Ramesh' });

      const res = await sellerA.client.post(`${API}/seller/orders/${shipA}/status`, { to: 'DELIVERED', location: 'Pune' }).expect(200);
      expect(res.body.status).toBe('DELIVERED');
      expect(res.body.deliveredAt).toBeTruthy();
      expect(res.body.shippingAddress.phone).not.toBe('+919876543210'); // masked after delivery
      expect(delivered).toContainEqual({ orderId, shipmentId: shipA, sellerId: sellerA.seller.id });

      const item = await t.prisma.orderItem.findFirstOrThrow({ where: { shipmentId: shipA }, include: { commission: true } });
      expect(item.status).toBe('DELIVERED');
      expect(item.returnWindowEndsAt).toBeTruthy();
      expect(item.commission?.eligibleAt?.toISOString()).toBe(item.returnWindowEndsAt!.toISOString());
      expect(item.commission!.eligibleAt!.getTime() - item.deliveredAt!.getTime()).toBe(7 * 24 * H);

      const after = await sellerA.client.post(`${API}/seller/orders/${shipA}/status`, { to: 'OUT_FOR_DELIVERY' }).expect(409);
      expect(after.body.code).toBe('INVALID_STATUS_TRANSITION');
      await sellerA.client.post(`${API}/seller/orders/${shipA}/cancel`, { reason: 'Too late now' }).expect(409);
      const label = await sellerA.client.get(`${API}/seller/orders/${shipA}/label`).expect(409);
      expect(label.body.code).toBe('LABEL_UNAVAILABLE');
    });

    it('audit-logs every seller mutation', async () => {
      const actions = (await t.prisma.auditLog.findMany({ where: { entityType: 'Shipment', entityId: shipA }, orderBy: { createdAt: 'asc' } })).map((a) => a.action);
      expect(actions).toEqual(['shipment.accept', 'shipment.pack', 'shipment.ship', 'shipment.status', 'shipment.status']);
    });

    it('customers download only their own invoices', async () => {
      const res = await customer.client.get(`${API}/orders/${orderId}/shipments/${shipA}/invoice`).buffer(true).parse(binaryParser).expect(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['content-disposition']).toMatch(/^attachment; filename="Invoice-\d{4}-[A-Z0-9]{3,4}-\d{6}\.pdf"$/);
      expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
      await otherCustomer.client.get(`${API}/orders/${orderId}/shipments/${shipA}/invoice`).expect(404);
      // seller-side download, scoped
      const s = await sellerA.client.get(`${API}/seller/orders/${shipA}/invoice`).buffer(true).parse(binaryParser).expect(200);
      expect((s.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
      await sellerB.client.get(`${API}/seller/orders/${shipA}/invoice`).expect(404);
    });
  });

  describe('seller cancellation', () => {
    it('cancels before shipping, releases stock, reverses commission and emits order.items_cancelled', async () => {
      const before = await stockOf(t.prisma, sellerA.variant.id);
      const { order, shipmentIds } = await createFulfilmentOrder(t.app, t.prisma, {
        userId: customer.user.id,
        paymentMethod: 'RAZORPAY',
        lines: [{ variantId: sellerA.variant.id, quantity: 3 }],
      });
      const ship = shipmentIds[0]!.shipmentId;
      expect(await stockOf(t.prisma, sellerA.variant.id)).toBe(before - 3);
      await sellerA.client.post(`${API}/seller/orders/${ship}/accept`).expect(200);

      await sellerA.client.post(`${API}/seller/orders/${ship}/cancel`, { reason: 'x' }).expect(400);
      const res = await sellerA.client.post(`${API}/seller/orders/${ship}/cancel`, { reason: 'Out of stock at warehouse' }).expect(200);
      expect(res.body).toMatchObject({ status: 'CANCELLED', allowedActions: [], codAmountPaise: 0 });
      expect(await stockOf(t.prisma, sellerA.variant.id)).toBe(before);

      const o = await t.prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: { items: { include: { commission: true } } } });
      expect(o.status).toBe('CANCELLED');
      expect(o.items[0]!.cancelReason).toBe('Out of stock at warehouse');
      expect(o.items[0]!.commission?.status).toBe('REVERSED');
      expect(cancelled).toContainEqual({ orderId: order.id, itemIds: [o.items[0]!.id], reason: 'Out of stock at warehouse', actor: 'SELLER' });
      const log = await t.prisma.inventoryLog.findFirst({ where: { variantId: sellerA.variant.id, reason: 'ORDER_CANCELLED', referenceId: order.id } });
      expect(log?.delta).toBe(3);
      expect(await t.prisma.auditLog.count({ where: { action: 'shipment.cancel', entityId: ship, actorId: sellerA.user.id } })).toBe(1);

      const again = await sellerA.client.post(`${API}/seller/orders/${ship}/cancel`, { reason: 'Second attempt' }).expect(409);
      expect(again.body.code).toBe('NOT_CANCELLABLE');
    });
  });

  describe('SLA and overdue flags', () => {
    let lateShip: string;

    beforeAll(async () => {
      const { shipmentIds } = await createFulfilmentOrder(t.app, t.prisma, {
        userId: otherCustomer.user.id,
        confirmedAt: new Date(Date.now() - 30 * H),
        lines: [{ variantId: sellerB.variant.id, quantity: 1 }],
      });
      lateShip = shipmentIds[0]!.shipmentId;
    });

    it('flags CONFIRMED packages older than 24h for the seller', async () => {
      const list = await sellerB.client.get(`${API}/seller/orders?slaBreached=true`).expect(200);
      expect(list.body.items.map((r: { shipmentId: string }) => r.shipmentId)).toEqual([lateShip]);
      expect(list.body.items[0].slaBreached).toBe(true);
      const counts = await sellerB.client.get(`${API}/seller/orders/counts`).expect(200);
      expect(counts.body.slaBreached).toBe(1);
      const fresh = await sellerB.client.get(`${API}/seller/orders?slaBreached=false`).expect(200);
      expect(fresh.body.items.map((r: { shipmentId: string }) => r.shipmentId)).not.toContain(lateShip);
    });

    it('lists overdue shipments for admins', async () => {
      const res = await support.get(`${API}/admin/shipments?overdue=true`).expect(200);
      expect(res.body.items.map((r: { id: string }) => r.id)).toEqual([lateShip]);
      expect(res.body.items[0]).toMatchObject({ overdue: true, status: 'CONFIRMED', seller: { id: sellerB.seller.id }, provider: 'MANUAL', itemCount: 1 });
      const bySeller = await support.get(`${API}/admin/shipments?sellerId=${sellerA.seller.id}`).expect(200);
      expect(bySeller.body.items.every((r: { seller: { id: string } }) => r.seller.id === sellerA.seller.id)).toBe(true);
      const byAwb = await support.get(`${API}/admin/shipments?q=DLV100200300`).expect(200);
      expect(byAwb.body.items).toHaveLength(1);
      expect(byAwb.body.items[0]).toMatchObject({ awbCode: 'DLV100200300', status: 'DELIVERED' });
      expect(byAwb.body.items[0].invoiceNumber).toMatch(/^\d{4}-/);
    });
  });

  describe('admin order operations', () => {
    let orderId: string;
    let shipA: string;
    let shipB: string;

    beforeAll(async () => {
      const { order, shipmentIds } = await createFulfilmentOrder(t.app, t.prisma, {
        userId: otherCustomer.user.id,
        paymentMethod: 'RAZORPAY',
        lines: [
          { variantId: sellerA.variant.id, quantity: 1 },
          { variantId: sellerB.variant.id, quantity: 2 },
        ],
      });
      orderId = order.id;
      shipA = shipmentIds.find((s) => s.sellerId === sellerA.seller.id)!.shipmentId;
      shipB = shipmentIds.find((s) => s.sellerId === sellerB.seller.id)!.shipmentId;
    });

    it('enforces RBAC', async () => {
      await catalog.get(`${API}/admin/orders`).expect(403);
      await customer.client.get(`${API}/admin/orders`).expect(403);
      await sellerA.client.get(`${API}/admin/shipments`).expect(403);
      await finance.get(`${API}/admin/orders`).expect(200);
      const denied = await finance.post(`${API}/admin/shipments/${shipA}/status`, { to: 'PROCESSING' }).expect(403);
      expect(denied.body.code).toBe('FORBIDDEN');
      await finance.post(`${API}/admin/orders/${orderId}/cancel`, { reason: 'Customer asked' }).expect(403);
      await t.http().get(`${API}/admin/orders`).expect(401);
    });

    it('lists and filters orders', async () => {
      const all = await support.get(`${API}/admin/orders?pageSize=50`).expect(200);
      expect(all.body.total).toBe(4);
      const row = all.body.items.find((r: { id: string }) => r.id === orderId);
      expect(row).toMatchObject({ status: 'CONFIRMED', paymentMethod: 'RAZORPAY', paymentStatus: 'CAPTURED', itemCount: 3, shipmentCount: 2, sellerCount: 2 });
      expect(row.customer).toMatchObject({ id: otherCustomer.user.id, email: otherCustomer.user.email });

      const byNumber = await support.get(`${API}/admin/orders?q=${row.orderNumber}`).expect(200);
      expect(byNumber.body.items.map((r: { id: string }) => r.id)).toEqual([orderId]);
      const byEmail = await support.get(`${API}/admin/orders?q=${encodeURIComponent(otherCustomer.user.email!.toUpperCase())}`).expect(200);
      expect(byEmail.body.total).toBe(2);
      const cod = await support.get(`${API}/admin/orders?paymentMethod=COD`).expect(200);
      expect(cod.body.items.every((r: { paymentMethod: string }) => r.paymentMethod === 'COD')).toBe(true);
      const delivered = await support.get(`${API}/admin/orders?status=CANCELLED`).expect(200);
      expect(delivered.body.total).toBe(1);
      const bySeller = await support.get(`${API}/admin/orders?sellerId=${sellerB.seller.id}`).expect(200);
      expect(bySeller.body.total).toBe(3);
      const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10); // IST calendar date
      const dated = await support.get(`${API}/admin/orders?from=2000-01-01&to=${today}`).expect(200);
      expect(dated.body.total).toBeGreaterThanOrEqual(3);
      const future = await support.get(`${API}/admin/orders?from=2099-01-01`).expect(200);
      expect(future.body.total).toBe(0);
      await support.get(`${API}/admin/orders?from=yesterday`).expect(400);
      await support.get(`${API}/admin/orders?status=NOPE`).expect(400);
    });

    it('returns full order detail', async () => {
      const res = await support.get(`${API}/admin/orders/${orderId}`).expect(200);
      expect(res.body).toMatchObject({
        id: orderId,
        customer: { id: otherCustomer.user.id },
        shippingAddress: { name: 'Asha Verma', phone: '+919876543210', state: 'MH' },
        invoices: [],
        refunds: [],
        returnRequests: [],
      });
      expect(res.body.items).toHaveLength(2);
      expect(res.body.items.every((i: { canCancel: boolean }) => i.canCancel)).toBe(true);
      expect(res.body.shipments).toHaveLength(2);
      expect(res.body.payments[0]).toMatchObject({ provider: 'RAZORPAY', status: 'CAPTURED' });
      await support.get(`${API}/admin/orders/does-not-exist`).expect(404);
    });

    it('overrides shipment status with any legal ADMIN transition', async () => {
      const illegal = await support.post(`${API}/admin/shipments/${shipA}/status`, { to: 'SHIPPED' }).expect(409);
      expect(illegal.body.code).toBe('INVALID_STATUS_TRANSITION');
      await support.post(`${API}/admin/shipments/${shipA}/status`, { to: 'PROCESSING', note: 'Accepted on behalf of seller' }).expect(200);
      const packed = await support.post(`${API}/admin/shipments/${shipA}/status`, { to: 'PACKED', weightGrams: 400 }).expect(200);
      const shipView = packed.body.shipments.find((s: { id: string }) => s.id === shipA);
      expect(shipView.status).toBe('PACKED');
      expect(shipView.invoice.invoiceNumber).toMatch(/-000002$/); // seller A's second invoice this FY
      expect(packed.body.invoices).toHaveLength(1);

      const shipped = await support.post(`${API}/admin/shipments/${shipA}/status`, { to: 'SHIPPED', courierName: 'Blue Dart', awbCode: 'BD99887766' }).expect(200);
      expect(shipped.body.shipments.find((s: { id: string }) => s.id === shipA)).toMatchObject({ status: 'SHIPPED', courierName: 'Blue Dart', awbCode: 'BD99887766' });
      const done = await support.post(`${API}/admin/shipments/${shipA}/status`, { to: 'DELIVERED', location: 'Pune' }).expect(200);
      const view = done.body.shipments.find((s: { id: string }) => s.id === shipA);
      expect(view.status).toBe('DELIVERED');
      expect(view.events.at(-1)).toMatchObject({ status: 'DELIVERED', source: 'ADMIN', location: 'Pune' });
      expect(delivered.some((d) => d.shipmentId === shipA)).toBe(true);
      const back = await support.post(`${API}/admin/shipments/${shipA}/status`, { to: 'PROCESSING' }).expect(409);
      expect(back.body.code).toBe('INVALID_STATUS_TRANSITION');
      await support.post(`${API}/admin/shipments/nope/status`, { to: 'PROCESSING' }).expect(404);
      expect(await t.prisma.auditLog.count({ where: { action: 'shipment.admin_status', entityId: shipA } })).toBe(4);
    });

    it('cancels only cancellable items, releases stock and emits order.items_cancelled (ADMIN)', async () => {
      const itemA = await t.prisma.orderItem.findFirstOrThrow({ where: { shipmentId: shipA } });
      const itemB = await t.prisma.orderItem.findFirstOrThrow({ where: { shipmentId: shipB } });
      const blocked = await support.post(`${API}/admin/orders/${orderId}/cancel`, { reason: 'Customer request', itemIds: [itemA.id, itemB.id] }).expect(409);
      expect(blocked.body).toMatchObject({ code: 'NOT_CANCELLABLE', details: { itemIds: [itemA.id] } });
      await support.post(`${API}/admin/orders/${orderId}/cancel`, { reason: 'Customer request', itemIds: ['unknown-item'] }).expect(404);

      const before = await stockOf(t.prisma, sellerB.variant.id);
      const res = await support.post(`${API}/admin/orders/${orderId}/cancel`, { reason: 'Customer request' }).expect(200);
      expect(res.body.cancelledItemIds).toEqual([itemB.id]);
      expect(await stockOf(t.prisma, sellerB.variant.id)).toBe(before + 2);
      expect(res.body.order.items.find((i: { id: string }) => i.id === itemB.id)).toMatchObject({ status: 'CANCELLED', canCancel: false, cancelReason: 'Customer request' });
      expect(res.body.order.shipments.find((s: { id: string }) => s.id === shipB).status).toBe('CANCELLED');
      expect(res.body.order.status).toBe('DELIVERED'); // the remaining active package was delivered
      expect(cancelled).toContainEqual({ orderId, itemIds: [itemB.id], reason: 'Customer request', actor: 'ADMIN' });
      expect(res.body.order.auditTrail.map((a: { action: string }) => a.action)).toEqual(expect.arrayContaining(['shipment.admin_status', 'order.cancel']));

      const nothing = await support.post(`${API}/admin/orders/${orderId}/cancel`, { reason: 'Again please' }).expect(409);
      expect(nothing.body.code).toBe('NOT_CANCELLABLE');
    });
  });

  describe('public PIN-code serviceability', () => {
    it('answers for the platform default origin and for a product’s seller', async () => {
      const plain = await t.http().get(`${API}/shipping/serviceability?pincode=411001`).expect(200);
      expect(plain.body).toMatchObject({ serviceable: true, etaDays: 5, codAvailable: true });
      expect(plain.body.deliveryEstimate).toMatch(/^Delivery by /);

      const local = await t.http().get(`${API}/shipping/serviceability?pincode=411001&productId=${sellerA.product.id}`).expect(200);
      expect(local.body).toMatchObject({ serviceable: true, etaDays: 3, codAvailable: true });

      const remote = await t.http().get(`${API}/shipping/serviceability?pincode=781001&productId=${sellerA.product.id}`).expect(200);
      expect(remote.body.etaDays).toBe(7);
    });

    it('honours the product COD flag and validates input', async () => {
      const { product } = await createProduct(t.prisma, sellerA.seller.id, { isCodAvailable: false });
      const res = await t.http().get(`${API}/shipping/serviceability?pincode=411001&productId=${product.id}`).expect(200);
      expect(res.body).toMatchObject({ serviceable: true, codAvailable: false });

      const bad = await t.http().get(`${API}/shipping/serviceability?pincode=012345`).expect(400);
      expect(bad.body.code).toBe('VALIDATION_FAILED');
      await t.http().get(`${API}/shipping/serviceability?pincode=41100`).expect(400);
      await t.http().get(`${API}/shipping/serviceability`).expect(400);
      await t.http().get(`${API}/shipping/serviceability?pincode=411001&productId=missing`).expect(404);
    });

    it('falls back to manual shipping when Shiprocket is selected without credentials', async () => {
      await t.app.get(SettingsService).set('shipping.provider', 'SHIPROCKET');
      try {
        const res = await t.http().get(`${API}/shipping/serviceability?pincode=411001&productId=${sellerA.product.id}`).expect(200);
        expect(res.body).toMatchObject({ serviceable: true, etaDays: 3 });
        const { shipmentIds } = await createFulfilmentOrder(t.app, t.prisma, { userId: customer.user.id, lines: [{ variantId: sellerA.variant.id, quantity: 1 }] });
        const id = shipmentIds[0]!.shipmentId;
        await sellerA.client.post(`${API}/seller/orders/${id}/accept`).expect(200);
        await sellerA.client.post(`${API}/seller/orders/${id}/pack`, { weightGrams: 300 }).expect(200);
        expect((await sellerA.client.post(`${API}/seller/orders/${id}/ship`, {}).expect(400)).body.code).toBe('VALIDATION_FAILED');
        const shipped = await sellerA.client.post(`${API}/seller/orders/${id}/ship`, { courierName: 'DTDC', awbCode: 'DTDC5550001' }).expect(200);
        expect(shipped.body).toMatchObject({ status: 'SHIPPED', provider: 'MANUAL', awbCode: 'DTDC5550001' });
      } finally {
        await t.app.get(SettingsService).set('shipping.provider', 'MANUAL');
      }
    });
  });
});
