import type { AiProductContent } from '@rshub/shared';
import { AiModule } from '../src/modules/ai/ai.module.js';
import type { TestApp } from './helpers/app.js';
import { createAiTestApp, ScriptedProvider, staffClient } from './helpers/ai.js';
import { sellerClient } from './helpers/cart-fixtures.js';
import { userClient } from './helpers/factories.js';

const URL = '/api/v1/ai/product-content';
const INPUT = {
  title: 'boAt Airdopes 141 TWS Earbuds',
  brand: 'boAt',
  categoryName: 'Audio',
  features: ['42 hours playback', 'ENx noise cancellation', 'IPX4 water resistance'],
  specs: 'Bluetooth 5.3; Driver 8 mm; Charging USB Type-C',
  audience: 'College students and commuters',
  tone: 'friendly' as const,
};

function modelJson(over: Partial<Record<keyof AiProductContent, unknown>> = {}): string {
  return JSON.stringify({
    seoTitle: 'boAt Airdopes 141 TWS Earbuds with 42 Hours Playback, ENx Noise Cancellation and IPX4',
    description:
      'Meet the boAt Airdopes 141, made for long college days and daily commutes.\n\nWith up to 42 hours of total playback, ENx noise cancellation for clear calls and IPX4 water resistance, these earbuds keep up with you.',
    highlights: ['Up to 42 hours of playback.', '- ENx noise cancellation for clearer calls', 'IPX4 water resistance', 'IPX4 water resistance'],
    specifications: [{ group: 'General', items: [{ label: 'Bluetooth', value: '5.3' }, { label: 'Driver', value: '8 mm' }, { label: 'Charging', value: 'USB Type-C' }] }],
    searchKeywords: ['Wireless Earbuds', 'tws earbuds', 'boat earbuds', 'wireless earbuds'],
    metaTitle: 'boAt Airdopes 141 TWS Earbuds | 42H Playback',
    metaDescription: 'Shop boAt Airdopes 141 TWS earbuds with 42 hours playback, ENx noise cancellation and IPX4 water resistance.',
    ...over,
  });
}

describe('AI product content generator (e2e)', () => {
  let t: TestApp;
  const fake = new ScriptedProvider();
  let seller: Awaited<ReturnType<typeof sellerClient>>;

  beforeAll(async () => {
    t = await createAiTestApp([AiModule], fake);
    await t.reset();
    seller = await sellerClient(t.app, t.prisma);
  });
  afterAll(async () => t.close());

  it('returns validated, normalised structured content and saves nothing', async () => {
    const productsBefore = await t.prisma.product.count();
    fake.script({ text: modelJson() });
    const res = await seller.client.post(URL, INPUT).expect(200);
    const body = res.body as AiProductContent;

    // one structured-output request on the fast model, no tools, seller input passed as data
    expect(fake.requests).toHaveLength(1);
    const req = fake.requests[0]!;
    expect(req.model).toBe('claude-haiku-5-5');
    expect(req.tools).toEqual([]);
    expect(req.outputSchema).toMatchObject({ type: 'object', additionalProperties: false, required: expect.arrayContaining(['metaTitle', 'metaDescription', 'highlights']) });
    expect(JSON.stringify(req.outputSchema)).not.toMatch(/maxLength|minLength|maxItems|minimum/);
    expect(req.messages[0]!.content).toContain('<seller_input>');
    expect(req.messages[0]!.content).toContain('College students and commuters');
    expect(req.system).toMatch(/Never invent specifications/);

    expect(body.highlights).toEqual(['Up to 42 hours of playback', 'ENx noise cancellation for clearer calls', 'IPX4 water resistance']);
    expect(body.searchKeywords).toEqual(['wireless earbuds', 'tws earbuds', 'boat earbuds']);
    expect(body.description.split('\n\n')).toHaveLength(2);
    expect(body.specifications).toEqual([{ group: 'General', items: [{ label: 'Bluetooth', value: '5.3' }, { label: 'Driver', value: '8 mm' }, { label: 'Charging', value: 'USB Type-C' }] }]);
    expect(Object.keys(body).sort()).toEqual(['description', 'highlights', 'metaDescription', 'metaTitle', 'searchKeywords', 'seoTitle', 'specifications']);
    expect(await t.prisma.product.count()).toBe(productsBefore);
  });

  it('enforces length and count limits (metaTitle ≤ 70, metaDescription ≤ 170, highlights ≤ 8)', async () => {
    fake.script({
      text: modelJson({
        metaTitle: 'boAt Airdopes 141 TWS Earbuds with 42 Hours Playback and ENx Noise Cancellation Technology',
        metaDescription: `${'Long battery life and clear calls for every commute. '.repeat(6)}`,
        highlights: Array.from({ length: 12 }, (_, i) => `Benefit number ${i + 1} for everyday listening`),
      }),
    });
    const body = (await seller.client.post(URL, { title: 'boAt Airdopes 141' }).expect(200)).body as AiProductContent;
    expect(body.metaTitle.length).toBeLessThanOrEqual(70);
    expect(body.metaTitle).toMatch(/^boAt Airdopes 141 TWS Earbuds with 42 Hours/);
    expect(body.metaTitle.endsWith(' ')).toBe(false);
    expect(body.metaDescription.length).toBeLessThanOrEqual(170);
    expect(body.highlights).toHaveLength(8);
  });

  it('rejects malformed model output (502 AI_BAD_OUTPUT) and refusals (422 AI_REFUSED)', async () => {
    fake.script({ text: 'Sure! Here is your content: seoTitle = nice earbuds' });
    expect((await seller.client.post(URL, INPUT).expect(502)).body.code).toBe('AI_BAD_OUTPUT');
    fake.script({ text: JSON.stringify({ seoTitle: 'x', description: 'too short' }) });
    expect((await seller.client.post(URL, INPUT).expect(502)).body.code).toBe('AI_BAD_OUTPUT');
    fake.script({ text: modelJson(), stopReason: 'max_tokens' });
    expect((await seller.client.post(URL, INPUT).expect(502)).body.code).toBe('AI_BAD_OUTPUT');
    fake.script({ text: '', stopReason: 'refusal' });
    expect((await seller.client.post(URL, INPUT).expect(422)).body.code).toBe('AI_REFUSED');
  });

  it('is limited to approved sellers and catalog.manage staff, with validated input', async () => {
    fake.script({ text: 'never' });
    await t.http().post(URL).send(INPUT).expect(401);
    await (await userClient(t.app, t.prisma)).client.post(URL, INPUT).expect(403);
    await (await sellerClient(t.app, t.prisma, { status: 'PENDING_REVIEW' })).client.post(URL, INPUT).expect(403);
    expect(fake.requests).toHaveLength(0);

    const staff = await staffClient(t.app, t.prisma, ['catalog.manage']);
    fake.script({ text: modelJson() });
    await staff.client.post(URL, INPUT).expect(200);

    expect((await seller.client.post(URL, { ...INPUT, title: '' }).expect(400)).body.code).toBe('VALIDATION_FAILED');
    await seller.client.post(URL, { ...INPUT, tone: 'angry' }).expect(400);
    await seller.client.post(URL, { ...INPUT, features: Array.from({ length: 21 }, () => 'x') }).expect(400);
  });
});
