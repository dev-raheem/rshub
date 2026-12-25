import { AiModule } from '../src/modules/ai/ai.module.js';
import { AI_PROVIDER } from '../src/modules/ai/providers/ai-provider.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { sellerClient } from './helpers/cart-fixtures.js';
import { userClient } from './helpers/factories.js';

/**
 * Boots the real provider factory (no override). setup-env blanks ANTHROPIC_API_KEY, so every AI
 * endpoint must answer 503 INTEGRATION_NOT_CONFIGURED and nothing may be persisted.
 */
describe('AI without an API key (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp({ features: [AiModule] });
    await t.reset();
  });
  afterAll(async () => t.close());

  it('resolves no provider', () => {
    expect(t.app.get(AI_PROVIDER, { strict: false })).toBeNull();
  });

  it('answers 503 INTEGRATION_NOT_CONFIGURED on every AI endpoint', async () => {
    const customer = await userClient(t.app, t.prisma);
    const admin = await userClient(t.app, t.prisma, ['ADMIN']);
    const seller = await sellerClient(t.app, t.prisma);

    const responses = [
      await t.http().post('/api/v1/ai/shopping/chat').send({ message: 'best mobile under 15000' }),
      await customer.client.post('/api/v1/ai/shopping/chat', { message: 'hi' }),
      await customer.client.post('/api/v1/ai/support/chat', { message: 'where is my order?' }),
      await admin.client.post('/api/v1/ai/admin/chat', { message: 'sales today' }),
      await seller.client.post('/api/v1/ai/product-content', { title: 'Cotton Kurta for Men' }),
    ];
    for (const res of responses) {
      expect(res.status).toBe(503);
      expect(res.body.code).toBe('INTEGRATION_NOT_CONFIGURED');
      expect(res.body.message).toMatch(/AI assistant is not configured/);
    }
    expect(await t.prisma.aiConversation.count()).toBe(0);
    expect(await t.prisma.aiMessage.count()).toBe(0);
  });

  it('still serves history endpoints', async () => {
    const customer = await userClient(t.app, t.prisma);
    expect((await customer.client.get('/api/v1/ai/conversations').expect(200)).body).toMatchObject({ items: [], total: 0 });
  });
});
