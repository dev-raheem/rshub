import { describe, expect, it } from 'vitest';
import { asList, initials, ratingShares, safeInternalHref, textBlocks, timeLeft } from './format';
import { productJsonLd, jsonLdString } from './jsonld';
import { isValidPincode, pushFront, sanitizeList } from './local-lists';
import type { ProductDetail } from '@rshub/shared';

describe('format helpers', () => {
  it('computes time left', () => {
    const now = Date.parse('2026-01-01T00:00:00Z');
    expect(timeLeft('2026-01-02T01:02:03Z', now)).toEqual({ days: 1, hours: 1, minutes: 2, seconds: 3, done: false });
    expect(timeLeft('2025-12-31T00:00:00Z', now).done).toBe(true);
    expect(timeLeft('not a date', now).done).toBe(true);
  });

  it('computes rating shares', () => {
    const s = ratingShares({ '1': 1, '2': 0, '3': 1, '4': 0, '5': 2 });
    expect(s[0]).toEqual({ star: 5, count: 2, percent: 50 });
    expect(ratingShares({ '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 })[0]!.percent).toBe(0);
  });

  it('splits text into paragraphs and lines', () => {
    expect(textBlocks('Hi there\nline 2\n\n\nNext <b>para</b>')).toEqual([['Hi there', 'line 2'], ['Next <b>para</b>']]);
  });

  it('only allows safe hrefs', () => {
    expect(safeInternalHref('/c/mobiles')).toBe('/c/mobiles');
    expect(safeInternalHref('//evil.com')).toBeNull();
    expect(safeInternalHref('javascript:alert(1)')).toBeNull();
    expect(safeInternalHref('https://rshub.in/x', 'https://rshub.in')).toBe('/x');
  });

  it('reads list envelopes', () => {
    expect(asList([1, 2])).toEqual([1, 2]);
    expect(asList({ items: [3] })).toEqual([3]);
    expect(asList(null)).toEqual([]);
    expect(initials('Asha Rao Kumar')).toBe('AK');
  });
});

describe('local lists', () => {
  it('pushes to the front without duplicates', () => {
    expect(pushFront(['a', 'B', 'c'], 'b', 3)).toEqual(['b', 'a', 'c']);
    expect(pushFront(['a', 'b', 'c'], 'd', 3)).toEqual(['d', 'a', 'b']);
    expect(pushFront(['a'], '  ', 3)).toEqual(['a']);
  });
  it('sanitizes stored data', () => {
    expect(sanitizeList(['x', 1, 'X', '', 'y'], 5)).toEqual(['x', 'y']);
    expect(sanitizeList('nope', 5)).toEqual([]);
  });
  it('validates PIN codes', () => {
    expect(isValidPincode('560001')).toBe(true);
    expect(isValidPincode('060001')).toBe(false);
    expect(isValidPincode('56001')).toBe(false);
  });
});

describe('product JSON-LD', () => {
  const base = {
    id: 'p1', slug: 's', title: 'Nova <script>', brand: { id: 'b', name: 'Nova', slug: 'nova', logoUrl: null }, imageUrl: '/i.jpg', hoverImageUrl: null,
    pricePaise: 149900, mrpPaise: 199900, discountPercent: 25, ratingAvg: 4.26, ratingCount: 12, inStock: true, isCodAvailable: true,
    freeDelivery: true, deliveryEstimate: '', defaultVariantId: 'v1', badges: [], description: 'desc', highlights: [], specifications: [],
    images: [{ id: 'i', url: '/i.jpg', alt: null, variantId: null }],
    variants: [
      { id: 'v1', sku: 'SKU1', title: null, color: null, colorHex: null, size: null, attributes: {}, pricePaise: 149900, mrpPaise: 199900, discountPercent: 25, inStock: true, availableQty: 5, isDefault: true },
    ],
    options: [], category: { id: 'c', name: 'Mobiles', slug: 'mobiles', breadcrumbs: [] },
    seller: { id: 's', storeName: 'Store', slug: 'store', ratingAvg: null, joinedAt: '' }, isReturnable: true, returnWindowDays: 7,
    warranty: null, countryOfOrigin: 'India', manufacturerDetails: null, ratingBreakdown: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 },
    metaTitle: null, metaDescription: null, tags: [], updatedAt: '',
  } as ProductDetail;

  it('emits offer, sku, brand and rating', () => {
    const ld = productJsonLd(base, 'https://x/p/s');
    expect(ld.sku).toBe('SKU1');
    expect(ld.offers).toMatchObject({ '@type': 'Offer', price: '1499.00', priceCurrency: 'INR', availability: 'https://schema.org/InStock' });
    expect(ld.aggregateRating).toMatchObject({ ratingValue: '4.3', reviewCount: 12 });
    expect(jsonLdString(ld)).not.toContain('<script>');
  });

  it('uses AggregateOffer for price ranges and omits rating without reviews', () => {
    const p = { ...base, ratingCount: 0, variants: [...base.variants, { ...base.variants[0]!, id: 'v2', sku: 'SKU2', pricePaise: 179900, inStock: false }] };
    const ld = productJsonLd(p, 'u');
    expect(ld.offers).toMatchObject({ '@type': 'AggregateOffer', lowPrice: '1499.00', highPrice: '1799.00' });
    expect(ld.aggregateRating).toBeUndefined();
  });
});

import { isLightColor, swatchColor } from './swatch';
describe('swatches', () => {
  it('maps colour names', () => {
    expect(swatchColor('Midnight Black')).toBe('#111827');
    expect(swatchColor('Sky Blue')).toBe('#2563eb');
    expect(swatchColor('Unobtainium')).toBeNull();
    expect(isLightColor('#ffffff')).toBe(true);
    expect(isLightColor('#111827')).toBe(false);
  });
});
