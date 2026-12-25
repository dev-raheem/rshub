import type { ProductImage, ProductVariant } from '@rshub/shared';
import { describe, expect, it } from 'vitest';
import { chooseOption, findVariant, imagesForVariant, initialVariant, optionState, stockMessage } from './variants';

const v = (id: string, color: string | null, size: string | null, inStock = true, extra: Partial<ProductVariant> = {}): ProductVariant => ({
  id,
  sku: id.toUpperCase(),
  title: null,
  color,
  colorHex: null,
  size,
  attributes: {},
  pricePaise: 100000,
  mrpPaise: 120000,
  discountPercent: 16,
  inStock,
  availableQty: inStock ? 10 : 0,
  isDefault: false,
  ...extra,
});

const variants = [v('a', 'Black', 'M'), v('b', 'Black', 'L', false), v('c', 'Blue', 'M'), v('d', 'Blue', 'XL')];

describe('variants', () => {
  it('finds the exact combination', () => {
    expect(findVariant(variants, { color: 'blue', size: 'XL' })?.id).toBe('d');
    expect(findVariant(variants, { color: 'Red', size: 'M' })).toBeNull();
  });

  it('chooses the initial variant from ?variant=, default, then in stock', () => {
    expect(initialVariant(variants, 'c')?.id).toBe('c');
    expect(initialVariant(variants, 'missing')?.id).toBe('a');
    expect(initialVariant([v('x', null, null, false), v('y', null, null, true, { isDefault: true })])?.id).toBe('y');
    expect(initialVariant([])).toBeNull();
  });

  it('reports option states for the current selection', () => {
    expect(optionState(variants, 'size', 'L', { color: 'Black', size: 'M' })).toBe('out-of-stock');
    expect(optionState(variants, 'size', 'XL', { color: 'Black', size: 'M' })).toBe('unavailable');
    expect(optionState(variants, 'size', 'XL', { color: 'Blue', size: 'M' })).toBe('available');
    expect(optionState(variants, 'color', 'Blue', { color: 'Black', size: 'L' })).toBe('available');
  });

  it('moves to the best variant when a combination does not exist', () => {
    expect(chooseOption(variants, { color: 'Black', size: 'M' }, 'size', 'XL')?.id).toBe('d');
    expect(chooseOption(variants, { color: 'Black', size: 'M' }, 'color', 'Blue')?.id).toBe('c');
  });

  it('orders variant images first', () => {
    const imgs: ProductImage[] = [
      { id: '1', url: '/1', alt: null, variantId: null },
      { id: '2', url: '/2', alt: null, variantId: 'c' },
      { id: '3', url: '/3', alt: null, variantId: 'd' },
    ];
    expect(imagesForVariant(imgs, 'c').map((i) => i.id)).toEqual(['2', '1']);
    expect(imagesForVariant(imgs, null).map((i) => i.id)).toEqual(['1']);
  });

  it('describes stock', () => {
    expect(stockMessage(v('z', null, null, true, { availableQty: 3 })).text).toBe('Hurry, only 3 left');
    expect(stockMessage(v('z', null, null, false)).tone).toBe('danger');
    expect(stockMessage(variants[0]!).tone).toBe('success');
  });
});
