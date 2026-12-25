import { DEFAULT_SETTINGS } from '@rshub/shared';
import { AdminModule } from '../src/modules/admin/admin.module.js';
import { actor, auditRows, type Actor } from './helpers/admin-fixtures.js';
import { createTestApp, type TestApp } from './helpers/app.js';

describe('Admin settings & integrations (e2e)', () => {
  let t: TestApp;
  let admin: Actor;
  let catalog: Actor;
  let customer: Actor;

  beforeAll(async () => {
    t = await createTestApp({ features: [AdminModule] });
    await t.reset();
    admin = await actor(t.app, t.prisma, ['ADMIN']);
    catalog = await actor(t.app, t.prisma, ['CATALOG_MANAGER']);
    customer = await actor(t.app, t.prisma, ['CUSTOMER']);
  });
  afterAll(async () => t.close());

  it('RBAC: settings and integrations need settings.manage', async () => {
    for (const c of [catalog, customer]) {
      expect((await c.client.get('/api/v1/admin/settings').expect(403)).body.code).toBe('FORBIDDEN');
      expect((await c.client.put('/api/v1/admin/settings/shipping.feePaise', { value: 1 }).expect(403)).body.code).toBe('FORBIDDEN');
      expect((await c.client.get('/api/v1/admin/integrations').expect(403)).body.code).toBe('FORBIDDEN');
    }
    await t.http().get('/api/v1/admin/settings').expect(401);
  });

  it('GET /settings/public (no auth) returns storefront settings with defaults', async () => {
    const res = await t.http().get('/api/v1/settings/public').expect(200);
    expect(res.body).toEqual({
      freeShippingThresholdPaise: DEFAULT_SETTINGS['shipping.freeThresholdPaise'],
      shippingFeePaise: DEFAULT_SETTINGS['shipping.feePaise'],
      codEnabled: true,
      codFeePaise: DEFAULT_SETTINGS['payment.codFeePaise'],
      codMaxOrderPaise: DEFAULT_SETTINGS['payment.codMaxOrderPaise'],
      returnWindowDays: DEFAULT_SETTINGS['returns.defaultWindowDays'],
      grievanceOfficer: DEFAULT_SETTINGS['platform.grievanceOfficer'],
      legalEntity: DEFAULT_SETTINGS['platform.legalEntity'],
      razorpayEnabled: true, // test env has Razorpay test credentials and the setting defaults to on
    });
  });

  it('GET /admin/settings lists every key with value, default and metadata', async () => {
    const res = await admin.client.get('/api/v1/admin/settings').expect(200);
    expect(res.body.map((s: { key: string }) => s.key).sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort());
    expect(res.body.find((s: { key: string }) => s.key === 'shipping.feePaise')).toEqual({
      key: 'shipping.feePaise',
      value: 4_000,
      defaultValue: 4_000,
      isDefault: true,
      updatedAt: null,
      updatedById: null,
    });
  });

  it('PUT validates per key, persists, audits and is reflected publicly', async () => {
    const ok = await admin.client.put('/api/v1/admin/settings/shipping.feePaise', { value: 5_900 }).expect(200);
    expect(ok.body).toMatchObject({ key: 'shipping.feePaise', value: 5_900, isDefault: false, updatedById: admin.user.id });
    expect((await t.http().get('/api/v1/settings/public').expect(200)).body.shippingFeePaise).toBe(5_900);
    const [log] = await auditRows(t.prisma, 'settings.update', 'shipping.feePaise');
    expect(log).toMatchObject({ actorId: admin.user.id, before: 4_000, after: 5_900 });

    const bad = async (key: string, value: unknown, status = 400) => (await admin.client.put(`/api/v1/admin/settings/${key}`, { value }).expect(status)).body;
    expect((await bad('shipping.feePaise', -1)).code).toBe('VALIDATION_FAILED');
    expect((await bad('shipping.feePaise', 10.5)).code).toBe('VALIDATION_FAILED');
    expect((await bad('shipping.freeThresholdPaise', '49900')).code).toBe('VALIDATION_FAILED');
    expect((await bad('tax.tcsRateBps', 10_001)).code).toBe('VALIDATION_FAILED');
    expect((await bad('commission.defaultRateBps', -1)).code).toBe('VALIDATION_FAILED');
    expect((await bad('payment.codEnabled', 'yes')).code).toBe('VALIDATION_FAILED');
    expect((await bad('shipping.provider', 'DELHIVERY')).code).toBe('VALIDATION_FAILED');
    const details = await bad('platform.grievanceOfficer', { name: 'Priya Nair' });
    expect(details.details.map((d: { path: string }) => d.path)).toEqual(expect.arrayContaining(['value.email', 'value.phone', 'value.address']));
    expect((await bad('platform.legalEntity', { name: 'RSHUB Pvt Ltd', gstin: 'NOTAGSTIN', cin: '', address: 'Mumbai 400001' })).code).toBe('VALIDATION_FAILED');
    expect((await bad('platform.unknownKey', 1, 404)).code).toBe('NOT_FOUND');
    // SHIPROCKET cannot be selected until its credentials are configured
    expect((await bad('shipping.provider', 'SHIPROCKET', 503)).code).toBe('INTEGRATION_NOT_CONFIGURED');
    expect((await t.prisma.setting.findUniqueOrThrow({ where: { key: 'shipping.feePaise' } })).value).toBe(5_900);
  });

  it('structured settings and toggles flow through to /settings/public', async () => {
    const officer = { name: 'Priya Nair', email: 'grievance@rshub.in', phone: '+91 98765 43210', address: '1 MG Road, Bengaluru 560001' };
    await admin.client.put('/api/v1/admin/settings/platform.grievanceOfficer', { value: officer }).expect(200);
    const legal = { name: 'RSHUB Commerce Pvt Ltd', gstin: '27AAACR5055K1Z7', cin: 'U74999MH2020PTC123456', address: 'Mumbai 400001' };
    await admin.client.put('/api/v1/admin/settings/platform.legalEntity', { value: legal }).expect(200);
    await admin.client.put('/api/v1/admin/settings/payment.razorpayEnabled', { value: false }).expect(200);
    await admin.client.put('/api/v1/admin/settings/payment.codEnabled', { value: false }).expect(200);
    await admin.client.put('/api/v1/admin/settings/returns.defaultWindowDays', { value: 10 }).expect(200);
    const pub = (await t.http().get('/api/v1/settings/public').expect(200)).body;
    expect(pub).toMatchObject({ grievanceOfficer: officer, legalEntity: legal, razorpayEnabled: false, codEnabled: false, returnWindowDays: 10 });
    await admin.client.put('/api/v1/admin/settings/payment.razorpayEnabled', { value: true }).expect(200);
    expect((await t.http().get('/api/v1/settings/public').expect(200)).body.razorpayEnabled).toBe(true);
  });

  it('GET /admin/integrations reports configured flags and missing env names, never values', async () => {
    const res = await admin.client.get('/api/v1/admin/integrations').expect(200);
    expect(Object.keys(res.body).sort()).toEqual(['ai', 'fcm', 'msg91', 'razorpay', 'razorpayWebhook', 's3', 'sentry', 'shiprocket', 'smtp']);
    expect(res.body.razorpay).toEqual({ configured: true, missingEnv: [] });
    expect(res.body.smtp).toEqual({ configured: false, missingEnv: ['SMTP_HOST'] });
    expect(res.body.msg91).toEqual({ configured: false, missingEnv: ['MSG91_AUTH_KEY', 'MSG91_OTP_TEMPLATE_ID'] });
    expect(res.body.shiprocket.configured).toBe(false);
    expect(res.body.shiprocket.missingEnv).toEqual(expect.arrayContaining(['SHIPPING_PROVIDER=SHIPROCKET', 'SHIPROCKET_EMAIL', 'SHIPROCKET_PASSWORD']));
    const json = JSON.stringify(res.body);
    expect(json).not.toContain('e2e_razorpay_secret');
    expect(json).not.toContain('rzp_test_e2e');
  });
});
