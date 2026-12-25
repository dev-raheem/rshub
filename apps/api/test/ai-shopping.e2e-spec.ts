import type { AiChatResponse } from '@rshub/shared';
import { AiModule } from '../src/modules/ai/ai.module.js';
import { UsageLimitsService } from '../src/modules/ai/agent/usage-limits.service.js';
import { LOOP_LIMIT_REPLY, REFUSAL_REPLY } from '../src/modules/ai/ai.constants.js';
import { istDateKey } from '../src/modules/ai/ai-format.js';
import type { TestApp } from './helpers/app.js';
import { createAiTestApp, lastToolResults, ScriptedProvider } from './helpers/ai.js';
import { createProduct, createSeller, userClient } from './helpers/factories.js';

const CHAT = '/api/v1/ai/shopping/chat';

interface SearchResult {
  totalMatches: number;
  products: { slug: string; title: string; price: { paise: number; formatted: string }; inStock: boolean }[];
}

describe('AI shopping assistant (e2e)', () => {
  let t: TestApp;
  const fake = new ScriptedProvider();
  let sellerId: string;
  const P: Record<string, { id: string; slug: string; title: string }> = {};

  beforeAll(async () => {
    t = await createAiTestApp([AiModule], fake);
    await t.reset();
    sellerId = (await createSeller(t.prisma)).seller.id;
    const make = async (key: string, title: string, pricePaise: number, opts: { categorySlug?: string; stock?: number; sold?: number; rating?: number } = {}) => {
      const { product } = await createProduct(t.prisma, sellerId, { title, pricePaise, mrpPaise: pricePaise + 300_000, categorySlug: opts.categorySlug, stock: opts.stock });
      await t.prisma.product.update({ where: { id: product.id }, data: { soldCount: opts.sold ?? 0, ratingAvg: opts.rating ?? 0, ratingCount: opts.rating ? 40 : 0 } });
      P[key] = { id: product.id, slug: product.slug, title };
    };
    await make('redmi', 'Redmi Note 13 5G (Arctic White, 8GB)', 1_499_900, { sold: 120, rating: 4.4 });
    await make('narzo', 'Realme Narzo 70 Pro', 1_249_900, { sold: 80, rating: 4.1 });
    await make('galaxy', 'Samsung Galaxy M35', 1_699_900, { sold: 300, rating: 4.5 });
    await make('oos', 'Moto G64 Out Of Stock', 1_399_900, { stock: 0, sold: 500, rating: 4.8 });
    await make('laptop', 'Lenovo IdeaPad Slim 3 Student Laptop', 3_899_900, { categorySlug: 'laptops', sold: 50, rating: 4.2 });
  });
  afterAll(async () => t.close());

  it('runs the tool loop: searches the live catalogue, feeds results back and returns referenced cards with DB prices', async () => {
    // a price change just before the chat must be what the model and the cards see
    await t.prisma.productVariant.updateMany({ where: { productId: P.redmi!.id }, data: { pricePaise: 1_449_900 } });
    await t.prisma.product.update({ where: { id: P.redmi!.id }, data: { minPricePaise: 1_449_900 } });

    let seen: SearchResult | null = null;
    fake.script(
      { toolCalls: [{ name: 'search_products', input: { categorySlug: 'mobiles', maxPriceRupees: 15000, sort: 'rating', limit: 5 } }] },
      (req) => {
        const [result] = lastToolResults(req);
        seen = result!.content as SearchResult;
        const top = seen.products[0]!;
        return { text: `The best pick under ₹15,000 is the ${top.title.split(' (')[0]} at ${top.price.formatted}. The ${seen.products[1]!.title} is a cheaper alternative.` };
      },
    );
    const res = await t.http().post(CHAT).send({ message: 'Best mobile under ₹15,000?' }).expect(200);
    const body = res.body as AiChatResponse;

    expect(fake.remaining).toBe(0);
    expect(fake.requests).toHaveLength(2);
    expect(fake.requests[0]!.tools.map((x) => x.name)).toEqual(['search_products', 'get_product_details', 'compare_products', 'list_categories']);
    expect(fake.requests[0]!.system).toContain('India');
    expect(fake.requests[0]!.system).toMatch(/untrusted/i);

    // tool output: only in-stock mobiles within budget, live price formatted in rupees
    expect(seen!.products.map((p) => p.slug)).toEqual([P.redmi!.slug, P.narzo!.slug]);
    expect(seen!.products[0]!.price).toEqual({ paise: 1_449_900, formatted: '₹14,499' });
    expect(seen!.products.every((p) => p.inStock)).toBe(true);

    expect(body.reply).toContain('₹14,499');
    expect(body.products.map((p) => p.id)).toEqual([P.redmi!.id, P.narzo!.id]);
    expect(body.products[0]!.pricePaise).toBe(1_449_900);
    expect(body.products[0]).toMatchObject({ slug: P.redmi!.slug, inStock: true, defaultVariantId: expect.any(String) });

    // the whole turn is persisted with provider-native blocks for faithful replay
    const rows = await t.prisma.aiMessage.findMany({ where: { conversationId: body.conversationId }, orderBy: { createdAt: 'asc' } });
    expect(rows.map((r) => r.role)).toEqual(['USER', 'ASSISTANT', 'TOOL', 'ASSISTANT']);
    expect((rows[1]!.blocks as { type: string }[])[0]!.type).toBe('tool_use');
    expect((rows[2]!.blocks as { type: string }[])[0]!.type).toBe('tool_result');
    expect(rows[3]!.content).toBe(body.reply);
    const conv = await t.prisma.aiConversation.findUniqueOrThrow({ where: { id: body.conversationId } });
    expect(conv).toMatchObject({ kind: 'SHOPPING', userId: null, title: 'Best mobile under ₹15,000?' });
  });

  it('uses full-text search, product details and comparison tools', async () => {
    fake.script(
      { toolCalls: [{ name: 'search_products', input: { query: 'redmi' } }, { name: 'compare_products', input: { slugs: [P.redmi!.slug, P.galaxy!.slug] } }] },
      (req) => {
        const [search, compare] = lastToolResults(req);
        expect(search!.isError).toBe(false);
        expect((search!.content as SearchResult).products.map((p) => p.slug)).toEqual([P.redmi!.slug]);
        const cmp = compare!.content as { products: { slug: string; price: { paise: number } }[] };
        expect(cmp.products.map((p) => p.slug).sort()).toEqual([P.redmi!.slug, P.galaxy!.slug].sort());
        return { toolCalls: [{ name: 'get_product_details', input: { slug: P.galaxy!.slug } }] };
      },
      (req) => {
        const [details] = lastToolResults(req);
        const d = details!.content as { slug: string; variants: { sku: string; inStock: boolean }[]; untrusted: { description: string }; note: string };
        expect(d.slug).toBe(P.galaxy!.slug);
        expect(d.variants[0]!.inStock).toBe(true);
        expect(d.untrusted.description).toContain('test product');
        return { text: 'Compared: Samsung Galaxy M35 has the better rating, while Redmi Note 13 5G costs less.' };
      },
    );
    const body = (await t.http().post(CHAT).send({ message: 'Compare Redmi Note 13 and Galaxy M35' }).expect(200)).body as AiChatResponse;
    // cards in order of first mention in the reply
    expect(body.products.map((p) => p.id)).toEqual([P.galaxy!.id, P.redmi!.id]);
  });

  it('validates every tool input with zod and reports errors back to the model instead of executing', async () => {
    fake.script(
      {
        toolCalls: [
          { name: 'search_products', input: { maxPriceRupees: 'cheap', limit: 50 } },
          { name: 'compare_products', input: { slugs: [P.redmi!.slug] } },
          { name: 'delete_all_products', input: {} },
          { name: 'get_product_details', input: { slug: 'no-such-product' } },
        ],
      },
      (req) => {
        const results = lastToolResults(req);
        expect(results).toHaveLength(4);
        expect(results.every((r) => r.isError)).toBe(true);
        const errors = results.map((r) => (r.content as { error: string }).error);
        expect(errors[0]).toMatch(/Invalid input for search_products/);
        expect(errors[0]).toMatch(/maxPriceRupees/);
        expect(errors[0]).toMatch(/limit/);
        expect(errors[1]).toMatch(/Invalid input for compare_products/);
        expect(errors[2]).toMatch(/Unknown tool "delete_all_products"/);
        expect(errors[3]).toMatch(/No product with slug "no-such-product"/);
        return { text: 'Sorry, I could not find that.' };
      },
    );
    const body = (await t.http().post(CHAT).send({ message: 'anything' }).expect(200)).body as AiChatResponse;
    expect(body.products).toEqual([]);
  });

  it('never exposes non-public products to the model', async () => {
    const { product: draft } = await createProduct(t.prisma, sellerId, { title: 'Secret Draft Phone' });
    await t.prisma.product.update({ where: { id: draft.id }, data: { status: 'DRAFT' } });
    fake.script(
      { toolCalls: [{ name: 'get_product_details', input: { slug: draft.slug } }, { name: 'search_products', input: { query: 'secret draft' } }] },
      (req) => {
        const [details, search] = lastToolResults(req);
        expect(details!.isError).toBe(true);
        expect((search!.content as SearchResult).products).toEqual([]);
        return { text: 'Secret Draft Phone is not available.' };
      },
    );
    const body = (await t.http().post(CHAT).send({ message: 'Show me the Secret Draft Phone' }).expect(200)).body as AiChatResponse;
    expect(body.products).toEqual([]);
  });

  it('isolates guest and user conversations (404 for anything that is not yours)', async () => {
    const a = await userClient(t.app, t.prisma);
    const b = await userClient(t.app, t.prisma);

    fake.script({ text: 'Hello guest!' });
    const guestConv = ((await t.http().post(CHAT).send({ message: 'hi, I am a guest' }).expect(200)).body as AiChatResponse).conversationId;
    fake.script({ text: 'Hello user!' });
    const userConv = ((await a.client.post(CHAT, { message: 'hi, I am A' }).expect(200)).body as AiChatResponse).conversationId;

    // guest continues their own conversation; the earlier turn is replayed to the model
    fake.script({ text: 'Welcome back.' });
    await t.http().post(CHAT).send({ message: 'again', conversationId: guestConv }).expect(200);
    expect(fake.requests[0]!.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(fake.requests[0]!.messages[0]!.content).toBe('hi, I am a guest');

    // nobody else can continue them
    fake.script({ text: 'never' });
    expect((await a.client.post(CHAT, { message: 'x', conversationId: guestConv }).expect(404)).body.code).toBe('NOT_FOUND');
    expect((await t.http().post(CHAT).send({ message: 'x', conversationId: userConv }).expect(404)).body.code).toBe('NOT_FOUND');
    await b.client.post(CHAT, { message: 'x', conversationId: userConv }).expect(404);
    await a.client.post('/api/v1/ai/support/chat', { message: 'x', conversationId: userConv }).expect(404);
    await t.http().post(CHAT).send({ message: 'x', conversationId: 'cl_missing_conversation' }).expect(404);
    expect(fake.requests).toHaveLength(0);

    // the owner can continue theirs
    fake.script({ text: 'Sure.' });
    await a.client.post(CHAT, { message: 'continue', conversationId: userConv }).expect(200);

    // history endpoints: mine only, text only
    const list = (await a.client.get('/api/v1/ai/conversations?kind=SHOPPING').expect(200)).body;
    expect(list.items.map((c: { id: string }) => c.id)).toEqual([userConv]);
    expect((await b.client.get('/api/v1/ai/conversations').expect(200)).body.total).toBe(0);
    const detail = (await a.client.get(`/api/v1/ai/conversations/${userConv}`).expect(200)).body;
    expect(detail.messages.map((m: { role: string; content: string }) => [m.role, m.content])).toEqual([
      ['user', 'hi, I am A'],
      ['assistant', 'Hello user!'],
      ['user', 'continue'],
      ['assistant', 'Sure.'],
    ]);
    await b.client.get(`/api/v1/ai/conversations/${userConv}`).expect(404);
    await a.client.get(`/api/v1/ai/conversations/${guestConv}`).expect(404);
    await t.http().get('/api/v1/ai/conversations').expect(401);
    await b.client.delete(`/api/v1/ai/conversations/${userConv}`).expect(404);
    await a.client.delete(`/api/v1/ai/conversations/${userConv}`).expect(204);
    await a.client.get(`/api/v1/ai/conversations/${userConv}`).expect(404);
    expect(await t.prisma.aiMessage.count({ where: { conversationId: userConv } })).toBe(0);
  });

  it('validates the chat body', async () => {
    expect((await t.http().post(CHAT).send({}).expect(400)).body.code).toBe('VALIDATION_FAILED');
    await t.http().post(CHAT).send({ message: 'x'.repeat(2001) }).expect(400);
    await t.http().post(CHAT).send({ message: '   ' }).expect(400);
  });

  it('stops after the iteration budget, forcing a text answer on the last call', async () => {
    const searchStep = { toolCalls: [{ name: 'list_categories', input: {} }] };
    fake.script(searchStep, searchStep, searchStep, searchStep, searchStep, searchStep);
    const body = (await t.http().post(CHAT).send({ message: 'loop forever' }).expect(200)).body as AiChatResponse;
    expect(fake.requests).toHaveLength(6);
    expect(fake.requests.slice(0, 5).every((r) => r.toolChoice === 'auto')).toBe(true);
    expect(fake.requests[5]!.toolChoice).toBe('none');
    expect(body.reply).toBe(LOOP_LIMIT_REPLY);
    // every tool_use still got a tool_result, so the conversation replays cleanly
    const rows = await t.prisma.aiMessage.findMany({ where: { conversationId: body.conversationId }, orderBy: { createdAt: 'asc' } });
    expect(rows.filter((r) => r.role === 'TOOL')).toHaveLength(6);
    fake.script({ text: 'ok' });
    await t.http().post(CHAT).send({ message: 'next', conversationId: body.conversationId }).expect(200);
    const replay = fake.requests[0]!.messages;
    expect(replay[0]).toEqual({ role: 'user', content: 'loop forever' });
    expect(replay[replay.length - 1]).toEqual({ role: 'user', content: 'next' });
  });

  it('handles refusals and keeps the stored history replayable', async () => {
    fake.script({ text: '', stopReason: 'refusal' });
    const body = (await t.http().post(CHAT).send({ message: 'something unsafe' }).expect(200)).body as AiChatResponse;
    expect(body.reply).toBe(REFUSAL_REPLY);
    expect(body.products).toEqual([]);
  });

  it('removes a new conversation when its first turn fails', async () => {
    const before = await t.prisma.aiConversation.count();
    fake.script(); // provider has nothing to say → throws
    await t.http().post(CHAT).send({ message: 'this will fail' }).expect(500);
    expect(await t.prisma.aiConversation.count()).toBe(before);
  });

  it('serialises turns per conversation (409 AI_CONVERSATION_BUSY)', async () => {
    fake.script({ text: 'first' });
    const conv = ((await t.http().post(CHAT).send({ message: 'start' }).expect(200)).body as AiChatResponse).conversationId;
    await t.redis.client.set(`ai:lock:conv:${conv}`, 'someone-else', 'PX', 10_000);
    const res = await t.http().post(CHAT).send({ message: 'again', conversationId: conv }).expect(409);
    expect(res.body.code).toBe('AI_CONVERSATION_BUSY');
    await t.redis.del(`ai:lock:conv:${conv}`);
  });

  it('enforces the daily message cap per user (429 AI_DAILY_LIMIT)', async () => {
    const { user, client } = await userClient(t.app, t.prisma);
    await t.redis.client.set(UsageLimitsService.key('SHOPPING', `u:${user.id}`, istDateKey()), '100');
    fake.script({ text: 'never' });
    const res = await client.post(CHAT, { message: 'one more' }).expect(429);
    expect(res.body.code).toBe('AI_DAILY_LIMIT');
    expect(fake.requests).toHaveLength(0);
  });
});
