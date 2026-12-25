import { couponUpsertSchema } from '@rshub/shared';
import { couponCreateSchema, couponPatchSchema, zDateInput } from './coupons.schemas.js';

const paths = (r: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
  (r.error?.issues ?? []).map((i) => i.path.map(String).join('.'));

describe('zDateInput', () => {
  it('accepts ISO strings and epoch milliseconds, rejects garbage', () => {
    expect(zDateInput.parse('2026-12-25T10:00:00.000Z').toISOString()).toBe(
      '2026-12-25T10:00:00.000Z',
    );
    expect(zDateInput.parse(Date.UTC(2026, 0, 1)).toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(zDateInput.safeParse('not-a-date').success).toBe(false);
    expect(zDateInput.safeParse('').success).toBe(false);
    // dates PostgreSQL cannot store (or obvious typos) are a 400, not a 500
    expect(zDateInput.safeParse(-8_640_000_000_000_000).success).toBe(false);
    expect(zDateInput.safeParse('+275760-09-13T00:00:00Z').success).toBe(false);
    expect(zDateInput.safeParse('1999-12-31T23:59:59Z').success).toBe(false);
  });

  it('bounds the integer columns', () => {
    const base = { code: 'BOUNDS1', type: 'FLAT', value: 100 };
    expect(paths(couponCreateSchema.safeParse({ ...base, value: 3_000_000_000 }))).toContain(
      'value',
    );
    expect(paths(couponCreateSchema.safeParse({ ...base, usageLimit: 3_000_000_000 }))).toContain(
      'usageLimit',
    );
    expect(paths(couponCreateSchema.safeParse({ ...base, usagePerUser: 3_000_000_000 }))).toContain(
      'usagePerUser',
    );
    expect(couponPatchSchema.safeParse({ value: 3_000_000_000 }).success).toBe(false);
    expect(couponPatchSchema.safeParse({ usageLimit: 3_000_000_000 }).success).toBe(false);
  });
});

describe('couponCreateSchema', () => {
  it('produces exactly what the shared couponUpsertSchema produces', () => {
    const input = {
      code: ' diwali20 ',
      description: ' Festive ',
      type: 'PERCENT',
      value: 2000,
      maxDiscountPaise: 50_000,
      startsAt: '2026-10-01T00:00:00.000Z',
      endsAt: '2026-11-01T00:00:00.000Z',
      categoryIds: ['c1'],
    };
    expect(couponCreateSchema.parse(input)).toEqual(couponUpsertSchema.parse(input));
    expect(couponCreateSchema.parse({ code: 'FLAT50', type: 'FLAT', value: 5_000 })).toMatchObject({
      code: 'FLAT50',
      minOrderPaise: 0,
      usagePerUser: 1,
      firstOrderOnly: false,
      categoryIds: [],
      isActive: true,
    });
  });

  it('keeps the shared cross-field rules and reports field paths', () => {
    expect(
      paths(couponCreateSchema.safeParse({ code: 'P95', type: 'PERCENT', value: 9500 })),
    ).toContain('value');
    expect(
      paths(
        couponCreateSchema.safeParse({
          code: 'DATES1',
          type: 'FLAT',
          value: 100,
          startsAt: '2026-02-01',
          endsAt: '2026-01-01',
        }),
      ),
    ).toContain('endsAt');
    expect(
      paths(
        couponCreateSchema.safeParse({
          code: 'DATES2',
          type: 'FLAT',
          value: 100,
          startsAt: 'soon',
        }),
      ),
    ).toContain('startsAt');
    expect(paths(couponCreateSchema.safeParse({ code: 'a!', type: 'FLAT', value: 100 }))).toContain(
      'code',
    );
  });
});

describe('couponPatchSchema', () => {
  it('leaves omitted fields undefined (no defaults) and allows clearing nullable dates', () => {
    expect(couponPatchSchema.parse({ value: 1500 })).toEqual({ value: 1500 });
    expect(couponPatchSchema.parse({ startsAt: null, endsAt: '2027-01-01T00:00:00Z' })).toEqual({
      startsAt: null,
      endsAt: new Date('2027-01-01T00:00:00Z'),
    });
  });
});

describe('OpenAPI generation (regression: z.coerce.date() aborts @nestjs/swagger)', () => {
  it('converts the request schemas to OpenAPI 3.0 input JSON Schema', () => {
    for (const schema of [couponCreateSchema, couponPatchSchema]) {
      const json = schema['~standard'].jsonSchema.input({ target: 'openapi-3.0' }) as {
        properties: Record<string, unknown>;
      };
      expect(JSON.stringify(json.properties.startsAt)).toContain('"string"');
    }
  });
});
