import { CartModule } from '../src/modules/cart/cart.module.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createProduct, createSeller, userClient } from './helpers/factories.js';

/**
 * Rate limits are skipped in tests unless THROTTLE_IN_TEST is set (read when the app boots), so this
 * file boots its own app with throttling on. Coupon codes are guessable secrets, so applying them
 * (and previewing them as a guest) is limited more tightly than the global default.
 */
describe('Cart rate limits (e2e)', () => {
  let t: TestApp;
  const previous = process.env.THROTTLE_IN_TEST;

  beforeAll(async () => {
    process.env.THROTTLE_IN_TEST = 'true';
    t = await createTestApp({ features: [CartModule] });
    await t.reset();
  });
  afterAll(async () => {
    await t.close();
    if (previous === undefined) delete process.env.THROTTLE_IN_TEST;
    else process.env.THROTTLE_IN_TEST = previous;
  });

  it('allows 20 coupon attempts per minute, then 429 RATE_LIMITED (other cart routes unaffected)', async () => {
    const c = (await userClient(t.app, t.prisma)).client;
    for (let i = 0; i < 20; i++) {
      expect((await c.post('/api/v1/cart/coupon', { code: `GUESS${i}` })).status).toBe(422);
    }
    const blocked = await c.post('/api/v1/cart/coupon', { code: 'GUESS99' }).expect(429);
    expect(blocked.body.code).toBe('RATE_LIMITED');
    await c.get('/api/v1/cart').expect(200);
  });

  it('allows 60 guest previews per minute', async () => {
    const sellerId = (await createSeller(t.prisma)).seller.id;
    const v = (await createProduct(t.prisma, sellerId)).variants[0]!;
    const body = { items: [{ variantId: v.id, quantity: 1 }], couponCode: 'PROBE1' };
    const statuses = await Promise.all(
      Array.from({ length: 61 }, () => t.http().post('/api/v1/cart/preview').send(body)),
    );
    expect(statuses.filter((r) => r.status === 200)).toHaveLength(60);
    expect(statuses.filter((r) => r.status === 429)).toHaveLength(1);
  });
});
