import { DomainEvents, type DomainEventMap } from '../src/common/events/domain-events.js';
import { RedisService } from '../src/common/redis/redis.service.js';
import { AppConfig } from '../src/config/app-config.js';
import { FulfilmentModule } from '../src/modules/fulfilment/fulfilment.module.js';
import { ShiprocketClient, ShiprocketHttp, type ShiprocketRequest, type ShiprocketResponse } from '../src/modules/fulfilment/shipping/shiprocket.client.js';
import { InvoicesModule } from '../src/modules/invoices/invoices.module.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createFulfilmentOrder, fulfilmentAdmin, fulfilmentCustomer, fulfilmentSeller } from './helpers/fulfilment.js';

const API = '/api/v1';
const WEBHOOK_TOKEN = 'e2e_shiprocket_webhook_token';
const ENV_KEYS = ['SHIPROCKET_EMAIL', 'SHIPROCKET_PASSWORD', 'SHIPROCKET_WEBHOOK_TOKEN'] as const;

/** In-memory fake of the Shiprocket API behind the injectable ShiprocketHttp transport. */
class FakeShiprocket {
  calls: ShiprocketRequest[] = [];
  logins = 0;
  tokenVersion = 1;
  /** answer the next authenticated call with 401 (token expired) */
  expireTokenOnce = false;
  failAwbOnce = false;
  awbSeq = 0;
  serviceable = true;
  serviceabilityDown = false;
  trackActivities: Record<string, unknown>[] = [];

  send = async (req: ShiprocketRequest): Promise<ShiprocketResponse> => {
    this.calls.push(req);
    if (req.path === '/auth/login') {
      this.logins++;
      const body = req.body as { email?: string; password?: string };
      if (body.email !== 'api@test.rshub' || body.password !== 'sr-secret') return { status: 401, body: { message: 'Invalid credentials' } };
      return { status: 200, body: { token: `tok-${this.tokenVersion}` } };
    }
    if (req.token !== `tok-${this.tokenVersion}`) return { status: 401, body: { message: 'Token has expired' } };
    if (this.expireTokenOnce) {
      this.expireTokenOnce = false;
      this.tokenVersion++;
      return { status: 401, body: { message: 'Token has expired' } };
    }
    switch (req.path) {
      case '/orders/create/adhoc':
        return { status: 200, body: { order_id: 7000 + this.calls.length, shipment_id: 9000 + this.calls.length, status: 'NEW', status_code: 1 } };
      case '/courier/assign/awb': {
        if (this.failAwbOnce) {
          this.failAwbOnce = false;
          return { status: 200, body: { awb_assign_status: 0, response: { data: { awb_assign_error: 'No courier serviceable for this pincode' } } } };
        }
        this.awbSeq++;
        return {
          status: 200,
          body: { awb_assign_status: 1, response: { data: { awb_code: `SR${100000 + this.awbSeq}`, courier_name: 'Xpressbees Surface', etd: '2026-12-30 18:00:00' } } },
        };
      }
      case '/courier/generate/pickup':
        return { status: 200, body: { pickup_status: 1 } };
      case '/courier/generate/label':
        return { status: 200, body: { label_created: 1, label_url: 'https://labels.shiprocket.test/label-123.pdf' } };
      case '/orders/cancel':
        return { status: 200, body: { message: 'Order cancelled' } };
      case '/courier/serviceability/':
        if (this.serviceabilityDown) return { status: 500, body: { message: 'Internal error' } };
        if (!this.serviceable) return { status: 404, body: { message: 'No courier available' } };
        return {
          status: 200,
          body: {
            status: 200,
            data: {
              recommended_courier_company_id: 2,
              available_courier_companies: [
                { courier_company_id: 1, courier_name: 'Slow Surface', estimated_delivery_days: '6', cod: 0 },
                { courier_company_id: 2, courier_name: 'Xpressbees Surface', estimated_delivery_days: '4', cod: 1 },
              ],
            },
          },
        };
      default:
        if (req.path.startsWith('/courier/track/awb/')) {
          return { status: 200, body: { tracking_data: { track_status: 1, shipment_track_activities: this.trackActivities } } };
        }
        return { status: 404, body: { message: `unexpected ${req.method} ${req.path}` } };
    }
  };

  last(path: string): ShiprocketRequest | undefined {
    return [...this.calls].reverse().find((c) => c.path === path);
  }
  count(path: string): number {
    return this.calls.filter((c) => c.path === path).length;
  }
}

describe('Fulfilment: Shiprocket integration (e2e, stubbed HTTP)', () => {
  let t: TestApp;
  const saved: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};
  const fake = new FakeShiprocket();
  const delivered: DomainEventMap['shipment.delivered'][] = [];
  let seller: Awaited<ReturnType<typeof fulfilmentSeller>>;
  let customer: Awaited<ReturnType<typeof fulfilmentCustomer>>;

  const webhook = (body: object, key: string | null = WEBHOOK_TOKEN, path = 'webhooks/shiprocket') => {
    const r = t.http().post(`${API}/${path}`);
    return (key === null ? r : r.set('x-api-key', key)).send(body);
  };

  async function packedOrder(qty = 1) {
    const { order, shipmentIds } = await createFulfilmentOrder(t.app, t.prisma, {
      userId: customer.user.id,
      deliveryState: 'KA',
      pincode: '560001',
      city: 'Bengaluru',
      paymentMethod: 'COD',
      shippingPaise: 4_000,
      lines: [{ variantId: seller.variant.id, quantity: qty }],
    });
    const id = shipmentIds[0]!.shipmentId;
    await seller.client.post(`${API}/seller/orders/${id}/accept`).expect(200);
    await seller.client.post(`${API}/seller/orders/${id}/pack`, { weightGrams: 1250, lengthCm: 20, breadthCm: 15, heightCm: 8 }).expect(200);
    return { order, shipmentId: id };
  }

  beforeAll(async () => {
    for (const k of ENV_KEYS) saved[k] = process.env[k];
    process.env.SHIPROCKET_EMAIL = 'api@test.rshub';
    process.env.SHIPROCKET_PASSWORD = 'sr-secret';
    process.env.SHIPROCKET_WEBHOOK_TOKEN = WEBHOOK_TOKEN;
    t = await createTestApp({ features: [FulfilmentModule, InvoicesModule] });
    await t.reset();
    t.app.get(ShiprocketHttp).send = fake.send;
    t.app.get(DomainEvents).on('shipment.delivered', (p) => void delivered.push(p));
    // the platform setting selects Shiprocket (env SHIPPING_PROVIDER stays MANUAL in tests)
    await t.prisma.setting.create({ data: { key: 'shipping.provider', value: 'SHIPROCKET' } });
    seller = await fulfilmentSeller(t.app, t.prisma, { state: 'MH' });
    customer = await fulfilmentCustomer(t.app, t.prisma);
  });
  afterAll(async () => {
    await t.close();
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it('refuses Shiprocket calls without credentials (INTEGRATION_NOT_CONFIGURED)', async () => {
    const config = t.app.get(AppConfig);
    const bare = new ShiprocketClient(t.app.get(ShiprocketHttp), t.app.get(RedisService), new AppConfig({ ...config.env, SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '' }));
    expect(bare.configured).toBe(false);
    const err = await bare.trackAwb('X1').catch((e: { code: string; getStatus(): number }) => e);
    expect(err).toMatchObject({ code: 'INTEGRATION_NOT_CONFIGURED' });
    expect((err as { getStatus(): number }).getStatus()).toBe(503);
  });

  it('serviceability uses Shiprocket couriers and caches the lane', async () => {
    const res = await t.http().get(`${API}/shipping/serviceability?pincode=560001&productId=${seller.product.id}`).expect(200);
    expect(res.body).toMatchObject({ serviceable: true, etaDays: 4, codAvailable: true });
    expect(res.body.deliveryEstimate).toMatch(/^Delivery by /);
    const q = fake.last('/courier/serviceability/')!.query!;
    expect(q).toMatchObject({ pickup_postcode: '400001', delivery_postcode: '560001', weight: 0.5, cod: 1 });
    const before = fake.count('/courier/serviceability/');
    await t.http().get(`${API}/shipping/serviceability?pincode=560001&productId=${seller.product.id}`).expect(200);
    expect(fake.count('/courier/serviceability/')).toBe(before); // served from Redis

    fake.serviceable = false;
    const none = await t.http().get(`${API}/shipping/serviceability?pincode=110001&productId=${seller.product.id}`).expect(200);
    expect(none.body).toEqual({ serviceable: false, etaDays: null, deliveryEstimate: null, codAvailable: false });
    fake.serviceable = true;
    expect(fake.logins).toBe(1); // bearer token cached in Redis

    // Shiprocket outage: the storefront still gets the zone-based estimate (same state MH → 3 days)
    fake.serviceabilityDown = true;
    const fallback = await t.http().get(`${API}/shipping/serviceability?pincode=411001&productId=${seller.product.id}`).expect(200);
    expect(fallback.body).toMatchObject({ serviceable: true, etaDays: 3, codAvailable: true });
    fake.serviceabilityDown = false;
  });

  describe('booking a package', () => {
    let shipmentId: string;
    let awb: string;

    it('creates the Shiprocket order, assigns an AWB, schedules pickup and stores the label', async () => {
      ({ shipmentId } = await packedOrder(2));
      const res = await seller.client.post(`${API}/seller/orders/${shipmentId}/ship`, {}).expect(200);
      expect(res.body).toMatchObject({ status: 'SHIPPED', provider: 'SHIPROCKET', courierName: 'Xpressbees Surface', labelUrl: 'https://labels.shiprocket.test/label-123.pdf' });
      awb = res.body.awbCode;
      expect(awb).toMatch(/^SR\d+$/);
      expect(res.body.trackingUrl).toBe(`https://shiprocket.co/tracking/${awb}`);
      expect(res.body.allowedActions).toEqual(['label', 'invoice']);

      const adhoc = fake.last('/orders/create/adhoc')!.body as Record<string, unknown>;
      expect(adhoc).toMatchObject({
        pickup_location: 'Primary',
        payment_method: 'COD',
        billing_city: 'Bengaluru',
        billing_state: 'Karnataka',
        billing_pincode: '560001',
        billing_phone: '9876543210',
        sub_total: 23600,
        shipping_charges: 40,
        weight: 1.25,
        length: 20,
        breadth: 15,
        height: 8,
      });
      expect((adhoc.order_items as unknown[])[0]).toMatchObject({ sku: seller.variant.sku, units: 2, selling_price: 11800, tax: 18 });
      expect(fake.count('/courier/generate/pickup')).toBe(1);

      const s = await t.prisma.shipment.findUniqueOrThrow({ where: { id: shipmentId } });
      expect(s).toMatchObject({ provider: 'SHIPROCKET', awbCode: awb, providerOrderId: expect.any(String), providerShipmentId: expect.any(String) });
      expect(s.expectedDeliveryAt?.toISOString()).toBe('2026-12-30T12:30:00.000Z');
    });

    it('redirects the label endpoint to the courier label', async () => {
      const res = await seller.client.get(`${API}/seller/orders/${shipmentId}/label`).redirects(0).expect(302);
      expect(res.headers.location).toBe('https://labels.shiprocket.test/label-123.pdf');
    });

    it('sellers cannot post delivery updates for courier-managed packages', async () => {
      const res = await seller.client.post(`${API}/seller/orders/${shipmentId}/status`, { to: 'DELIVERED' }).expect(409);
      expect(res.body.code).toBe('PROVIDER_MANAGED');
    });

    it('re-logs in once when the cached token expires', async () => {
      const { shipmentId: second } = await packedOrder();
      fake.expireTokenOnce = true;
      const logins = fake.logins;
      await seller.client.post(`${API}/seller/orders/${second}/ship`, {}).expect(200);
      expect(fake.logins).toBe(logins + 1);
    });

    it('rolls back a half-booked order when no courier can be assigned', async () => {
      const { shipmentId: third } = await packedOrder();
      fake.failAwbOnce = true;
      const cancels = fake.count('/orders/cancel');
      const res = await seller.client.post(`${API}/seller/orders/${third}/ship`, {}).expect(502);
      expect(res.body.code).toBe('SHIPPING_PROVIDER_ERROR');
      expect(fake.count('/orders/cancel')).toBe(cancels + 1);
      const s = await t.prisma.shipment.findUniqueOrThrow({ where: { id: third } });
      expect(s).toMatchObject({ status: 'PACKED', awbCode: null });
      // the ship lock was released: a retry succeeds
      await seller.client.post(`${API}/seller/orders/${third}/ship`, {}).expect(200);
    });

    describe('tracking webhook', () => {
      const payload = (status: string, ts: string, extra: object = {}) => ({
        awb,
        courier_name: 'Xpressbees Surface',
        current_status: status,
        current_timestamp: ts,
        etd: '2026-12-31 18:00:00',
        is_return: 0,
        scans: [{ date: ts, activity: `${status} scan`, location: 'Bengaluru Hub (Karnataka)', 'sr-status-label': status }],
        ...extra,
      });

      it('authenticates with the x-api-key token', async () => {
        expect((await webhook(payload('IN TRANSIT', '26 12 2026 10:00:00'), null).expect(401)).body.code).toBe('UNAUTHENTICATED');
        await webhook(payload('IN TRANSIT', '26 12 2026 10:00:00'), 'wrong-token').expect(401);
        await webhook(payload('IN TRANSIT', '26 12 2026 10:00:00'), `${WEBHOOK_TOKEN}x`).expect(401);
        // an unset token rejects everything
        const env = t.app.get(AppConfig).env as { SHIPROCKET_WEBHOOK_TOKEN: string };
        env.SHIPROCKET_WEBHOOK_TOKEN = '';
        try {
          await webhook(payload('IN TRANSIT', '26 12 2026 10:00:00'), '').expect(401);
          await webhook(payload('IN TRANSIT', '26 12 2026 10:00:00'), WEBHOOK_TOKEN).expect(401);
        } finally {
          env.SHIPROCKET_WEBHOOK_TOKEN = WEBHOOK_TOKEN;
        }
        expect(await t.prisma.webhookEvent.count()).toBe(0);
        // valid key but invalid payload
        await webhook({ current_status: 'DELIVERED' }).expect(400);
      });

      it('records non-transition scans as tracking events and dedupes redeliveries', async () => {
        const body = payload('IN TRANSIT', '26 12 2026 10:00:00');
        const first = await webhook(body).expect(200);
        expect(first.body).toEqual({ received: true, result: 'processed', applied: [] });
        const dup = await webhook(body).expect(200);
        expect(dup.body.result).toBe('duplicate');
        const events = await t.prisma.trackingEvent.findMany({ where: { shipmentId, source: 'COURIER' } });
        expect(events).toHaveLength(1);
        expect(events[0]).toMatchObject({ status: null, description: 'In Transit — IN TRANSIT scan', location: 'Bengaluru Hub (Karnataka)' });
        expect(events[0]!.occurredAt.toISOString()).toBe('2026-12-26T04:30:00.000Z');
        const ev = await t.prisma.webhookEvent.findFirstOrThrow({ where: { provider: 'shiprocket' } });
        expect(ev).toMatchObject({ eventId: `${awb}:IN TRANSIT:2026-12-26T04:30:00.000Z`, status: 'PROCESSED' });
        const s = await t.prisma.shipment.findUniqueOrThrow({ where: { id: shipmentId } });
        expect(s.expectedDeliveryAt?.toISOString()).toBe('2026-12-31T12:30:00.000Z');
      });

      it('maps OUT FOR DELIVERY and DELIVERED through the state machine as COURIER', async () => {
        const ofd = await webhook(payload('OUT FOR DELIVERY', '27 12 2026 08:00:00'), WEBHOOK_TOKEN, 'webhooks/courier-tracking').expect(200);
        expect(ofd.body).toMatchObject({ result: 'processed', applied: ['OUT_FOR_DELIVERY'] });
        const rto = await webhook(payload('RTO INITIATED', '27 12 2026 09:00:00')).expect(200);
        expect(rto.body.applied).toEqual([]);
        expect((await t.prisma.shipment.findUniqueOrThrow({ where: { id: shipmentId } })).status).toBe('OUT_FOR_DELIVERY');

        const del = await webhook(payload('DELIVERED', '27 12 2026 14:00:00')).expect(200);
        expect(del.body.applied).toEqual(['DELIVERED']);
        const s = await t.prisma.shipment.findUniqueOrThrow({ where: { id: shipmentId }, include: { events: { orderBy: { occurredAt: 'asc' } }, items: { include: { commission: true } } } });
        expect(s.status).toBe('DELIVERED');
        expect(s.items[0]!.commission?.eligibleAt).toBeTruthy();
        const deliveredEv = s.events.find((e) => e.status === 'DELIVERED')!;
        expect(deliveredEv).toMatchObject({ source: 'COURIER', location: 'Bengaluru Hub (Karnataka)' });
        expect(deliveredEv.occurredAt.toISOString()).toBe('2026-12-27T08:30:00.000Z');
        expect(s.events.some((e) => e.status === null && e.description.startsWith('RTO Initiated'))).toBe(true);
        expect(delivered.some((d) => d.shipmentId === shipmentId)).toBe(true);

        // a late, out-of-order scan never moves a delivered package backwards
        const late = await webhook(payload('IN TRANSIT', '26 12 2026 20:00:00')).expect(200);
        expect(late.body).toMatchObject({ result: 'processed', applied: [] });
        expect((await t.prisma.shipment.findUniqueOrThrow({ where: { id: shipmentId } })).status).toBe('DELIVERED');
      });

      it('ignores unknown AWBs and manually shipped packages', async () => {
        const res = await webhook({ ...payload('DELIVERED', '27 12 2026 14:00:00'), awb: 'NOPE000' }).expect(200);
        expect(res.body.result).toBe('ignored');
        const ev = await t.prisma.webhookEvent.findFirstOrThrow({ where: { eventId: { startsWith: 'NOPE000:' } } });
        expect(ev).toMatchObject({ status: 'IGNORED', error: 'Unknown AWB' });

        // an admin records a self-booked courier: the package stays MANUAL and courier webhooks never touch it
        const { shipmentId: manualId } = await packedOrder();
        const support = (await fulfilmentAdmin(t.app, t.prisma, ['SUPPORT'])).client;
        await support.post(`${API}/admin/shipments/${manualId}/status`, { to: 'SHIPPED', courierName: 'India Post', awbCode: 'MANUAL-AWB-1' }).expect(200);
        const r = await webhook({ ...payload('DELIVERED', '27 12 2026 15:00:00'), awb: 'MANUAL-AWB-1' }).expect(200);
        expect(r.body.result).toBe('ignored');
        expect(await t.prisma.shipment.findUniqueOrThrow({ where: { id: manualId } })).toMatchObject({ provider: 'MANUAL', status: 'SHIPPED' });
        const ignored = await t.prisma.webhookEvent.findFirstOrThrow({ where: { eventId: { startsWith: 'MANUAL-AWB-1:' } } });
        expect(ignored).toMatchObject({ status: 'IGNORED', error: 'Not a Shiprocket shipment' });
      });
    });

    it('admins can pull the courier timeline as a webhook fallback', async () => {
      const { shipmentId: id } = await packedOrder();
      const res = await seller.client.post(`${API}/seller/orders/${id}/ship`, {}).expect(200);
      const thisAwb = res.body.awbCode as string;
      fake.trackActivities = [
        { date: '2026-12-26 09:00:00', status: 'PKD', activity: 'Picked up', location: 'Mumbai', 'sr-status-label': 'PICKED UP' },
        { date: '2026-12-27 07:00:00', status: 'OFD', activity: 'Out for delivery', location: 'Bengaluru', 'sr-status-label': 'OUT FOR DELIVERY' },
      ];
      const support = (await fulfilmentAdmin(t.app, t.prisma, ['SUPPORT'])).client;
      const sync = await support.post(`${API}/admin/shipments/${id}/sync-tracking`).expect(200);
      expect(sync.body).toMatchObject({ fetched: 2, processed: 2, applied: ['OUT_FOR_DELIVERY'] });
      expect(sync.body.order.shipments[0]).toMatchObject({ id, status: 'OUT_FOR_DELIVERY', awbCode: thisAwb });
      expect(fake.last(`/courier/track/awb/${thisAwb}`)).toBeTruthy();
      const again = await support.post(`${API}/admin/shipments/${id}/sync-tracking`).expect(200);
      expect(again.body).toMatchObject({ fetched: 2, processed: 0, applied: [] });

      const finance = (await fulfilmentAdmin(t.app, t.prisma, ['FINANCE'])).client;
      await finance.post(`${API}/admin/shipments/${id}/sync-tracking`).expect(403);
    });
  });
});
