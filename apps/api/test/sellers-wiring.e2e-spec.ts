import { CommissionsModule } from '../src/modules/commissions/commissions.module.js';
import { PayoutEligibilityService } from '../src/modules/payouts/payout-eligibility.service.js';
import { PayoutsModule } from '../src/modules/payouts/payouts.module.js';
import { SellersModule } from '../src/modules/sellers/sellers.module.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { userClient } from './helpers/factories.js';
import { sellerWithClient } from './helpers/sellers-fixtures.js';

/** The three sellers-finance modules boot together (as in production) without DI or route clashes. */
describe('Sellers-finance module wiring (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp({ features: [SellersModule, CommissionsModule, PayoutsModule] });
    await t.reset();
  });
  afterAll(async () => t.close());

  it('serves every seller and admin route family', async () => {
    const seller = await sellerWithClient(t.app, t.prisma);
    for (const path of ['/seller/me', '/seller/dashboard', '/seller/analytics', '/seller/commissions', '/seller/commission-report', '/seller/payouts']) {
      await seller.client.get(`/api/v1${path}`).expect(200);
    }
    const admin = (await userClient(t.app, t.prisma, ['ADMIN'])).client;
    for (const path of ['/admin/sellers', `/admin/sellers/${seller.seller.id}`, '/admin/commission-rules', '/admin/commissions', '/admin/commissions/summary', '/admin/payouts', '/admin/payouts/eligible']) {
      await admin.get(`/api/v1${path}`).expect(200);
    }
    expect(await t.app.get(PayoutEligibilityService).runEligibility()).toEqual({ moved: 0, skipped: false });
  });
});
