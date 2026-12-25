import type { VariantInput } from '@rshub/shared';
import {
  contentChanged,
  type ContentSnapshot,
  type ExistingVariant,
  PlanError,
  planVariants,
  productSlug,
  validateImages,
} from './product-write-plan.js';

const v = (sku: string, extra: Partial<VariantInput> = {}): VariantInput => ({
  sku,
  pricePaise: 10_000,
  mrpPaise: 12_000,
  stock: 5,
  attributes: {},
  ...extra,
});

const ex = (id: string, sku: string, extra: Partial<ExistingVariant> = {}): ExistingVariant => ({
  id,
  sku,
  title: null,
  color: 'Black',
  colorHex: null,
  size: null,
  attributes: {},
  isDefault: false,
  isActive: true,
  stock: 5,
  ...extra,
});

describe('productSlug', () => {
  it('slugifies with a suffix and stays within 80 chars', () => {
    expect(productSlug('Apple iPhone 15 (128 GB)', 'ab12cd')).toBe('apple-iphone-15-128-gb-ab12cd');
    expect(productSlug('x'.repeat(200), 'ab12cd')).toHaveLength(80);
    expect(productSlug('मोबाइल फ़ोन', 'ab12cd')).toBe('product-ab12cd');
  });
});

describe('planVariants', () => {
  it('creates everything on create and picks the first active as default', () => {
    const plan = planVariants([], [v('A', { isActive: false }), v('B'), v('C')], { creating: true });
    expect(plan.creates.map((c) => [c.input.sku, c.isDefault, c.isActive])).toEqual([
      ['A', false, false],
      ['B', true, true],
      ['C', false, true],
    ]);
  });

  it('honours an explicit isDefault on an active variant', () => {
    const plan = planVariants([], [v('A'), v('B', { isDefault: true })], { creating: true });
    expect(plan.creates.find((c) => c.isDefault)?.input.sku).toBe('B');
  });

  it('rejects ids on create, duplicates, unknown ids and all-inactive payloads', () => {
    expect(() => planVariants([], [v('A', { id: 'x' })], { creating: true })).toThrow(PlanError);
    expect(() => planVariants([], [v('A'), v('a')], { creating: true })).toThrow(/Duplicate SKU/);
    expect(() => planVariants([ex('1', 'A')], [v('A', { id: 'nope' })], { creating: false })).toThrow(/Unknown variant/);
    expect(() => planVariants([], [v('A', { isActive: false })], { creating: true })).toThrow(/active/);
  });

  it('matches by id or sku, deactivates missing variants, keeps current default', () => {
    const existing = [ex('1', 'A', { isDefault: true }), ex('2', 'B'), ex('3', 'C')];
    const plan = planVariants(existing, [v('A2', { id: '1', color: 'Black' }), v('B', { color: 'Black' }), v('D')], { creating: false });
    expect(plan.updates.map((u) => [u.id, u.input.sku, u.isDefault])).toEqual([
      ['1', 'A2', true],
      ['2', 'B', false],
    ]);
    expect(plan.creates.map((c) => c.input.sku)).toEqual(['D']);
    expect(plan.deactivate.map((d) => d.id)).toEqual(['3']);
    expect(plan.contentChange).toBe(true); // new active variant + sku change
  });

  it('price/stock-only edits are not content changes', () => {
    const existing = [ex('1', 'A', { isDefault: true, stock: 5 })];
    const plan = planVariants(existing, [v('A', { color: 'Black', pricePaise: 9_000, mrpPaise: 15_000, stock: 50 })], { creating: false });
    expect(plan.contentChange).toBe(false);
    expect(plan.updates[0]).toMatchObject({ stockChanged: true, descriptiveChange: false });
  });

  it('descriptive edits (colour/size/title) are content changes', () => {
    const existing = [ex('1', 'A', { isDefault: true })];
    expect(planVariants(existing, [v('A', { color: 'Red' })], { creating: false }).contentChange).toBe(true);
    expect(planVariants(existing, [v('A', { color: 'Black', size: 'XL' })], { creating: false }).contentChange).toBe(true);
  });
});

describe('validateImages', () => {
  const prefix = 'http://localhost:4000/media/product/';
  it('accepts storage URLs and grandfathered URLs', () => {
    expect(() =>
      validateImages(
        [{ url: `${prefix}2026/12/abc.webp` }, { url: 'https://cdn.old/x.webp', variantSku: 'A' }],
        [prefix],
        new Set(['https://cdn.old/x.webp']),
        new Set(['A']),
      ),
    ).not.toThrow();
  });

  it('rejects foreign URLs, traversal and unknown variant SKUs', () => {
    expect(() => validateImages([{ url: 'https://evil.example/x.png' }], [prefix], new Set(), new Set())).toThrow(PlanError);
    expect(() => validateImages([{ url: `${prefix}../kyc/x.pdf` }], [prefix], new Set(), new Set())).toThrow(PlanError);
    expect(() => validateImages([{ url: `${prefix}a.webp?x=1` }], [prefix], new Set(), new Set())).toThrow(PlanError);
    expect(() => validateImages([{ url: `${prefix}a.webp`, variantSku: 'Z' }], [prefix], new Set(), new Set(['A']))).toThrow(/variantSku/);
  });
});

describe('contentChanged', () => {
  const base: ContentSnapshot = {
    title: 'T',
    description: 'D',
    highlights: ['h'],
    specifications: [],
    categoryId: 'c',
    brandId: null,
    images: [{ url: 'u', alt: null, variantSku: null }],
  };
  it('detects content edits only', () => {
    expect(contentChanged(base, { ...base })).toBe(false);
    expect(contentChanged(base, { ...base, title: 'T2' })).toBe(true);
    expect(contentChanged(base, { ...base, images: [] })).toBe(true);
    expect(contentChanged(base, { ...base, brandId: 'b' })).toBe(true);
  });
});
