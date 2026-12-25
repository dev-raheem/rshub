import { buildOptions, type ProductDetailRow, ratingBreakdown, toAttributes, toProductDetail, toSpecGroups } from './product-mappers.js';

const now = new Date('2026-12-24T10:00:00Z');

function detailRow(): ProductDetailRow {
  return {
    id: 'p1',
    slug: 'phone-x',
    title: 'Phone X',
    sellerId: 's1',
    minPricePaise: 1_000_00,
    mrpPaise: 1_500_00,
    discountPercent: 33,
    ratingAvg: 4.26,
    ratingCount: 10,
    totalStock: 30,
    isCodAvailable: true,
    soldCount: 60,
    publishedAt: new Date('2026-12-01T00:00:00Z'),
    createdAt: new Date('2026-11-01T00:00:00Z'),
    updatedAt: new Date('2026-12-20T00:00:00Z'),
    brand: { id: 'b1', name: 'Acme', slug: 'acme', logoUrl: null },
    description: 'desc',
    highlights: ['h1'],
    specifications: [{ group: 'General', items: [{ label: 'RAM', value: '8 GB' }, { label: 1, value: 'bad' }] }, 'junk'],
    isReturnable: true,
    returnWindowDays: 7,
    warranty: '1 year',
    countryOfOrigin: 'India',
    manufacturerDetails: null,
    metaTitle: null,
    metaDescription: null,
    tags: ['phone'],
    images: [
      { id: 'i1', url: 'u1', alt: null, variantId: null },
      { id: 'i2', url: 'u2', alt: 'back', variantId: null },
      { id: 'i3', url: 'u3', alt: null, variantId: 'v2' },
    ],
    variants: [
      { id: 'v1', sku: 'A', title: null, color: 'Black', colorHex: null, size: '128 GB', attributes: { ram: '8 GB' }, pricePaise: 1_200_00, mrpPaise: 1_500_00, isDefault: false, inventory: { stock: 25 } },
      { id: 'v2', sku: 'B', title: null, color: 'Blue', colorHex: '#0000ff', size: '128 GB', attributes: {}, pricePaise: 1_000_00, mrpPaise: 1_500_00, isDefault: true, inventory: { stock: 0 } },
      { id: 'v3', sku: 'C', title: null, color: 'Black', colorHex: '#000000', size: '256 GB', attributes: {}, pricePaise: 1_400_00, mrpPaise: 1_400_00, isDefault: false, inventory: null },
    ],
    category: { id: 'c1', name: 'Mobiles', slug: 'mobiles', path: 'c1' },
    seller: { id: 's1', storeName: 'Store', slug: 'store', ratingAvg: 4.44, createdAt: new Date('2026-01-01T00:00:00Z') },
  } as ProductDetailRow;
}

describe('product-mappers', () => {
  it('maps a ProductDetail with card fields, capped availability and options', () => {
    const d = toProductDetail(detailRow(), { freeShippingThresholdPaise: 49_900, now }, {
      breadcrumbs: [{ name: 'Mobiles', slug: 'mobiles' }],
      ratingBreakdown: ratingBreakdown([{ rating: 5, count: 7 }, { rating: 4, count: 3 }]),
    });
    // card part uses the default variant (v2)
    expect(d).toMatchObject({
      id: 'p1',
      pricePaise: 1_000_00,
      mrpPaise: 1_500_00,
      discountPercent: 33,
      defaultVariantId: 'v2',
      imageUrl: 'u1',
      hoverImageUrl: 'u2',
      ratingAvg: 4.3,
      inStock: true,
      freeDelivery: true,
      badges: expect.arrayContaining(['Bestseller']),
    });
    expect(d.variants.map((v) => [v.id, v.availableQty, v.inStock, v.discountPercent])).toEqual([
      ['v1', 10, true, 20],
      ['v2', 0, false, 33],
      ['v3', 0, false, 0],
    ]);
    expect(d.variants[0]!.attributes).toEqual({ ram: '8 GB' });
    expect(d.options).toEqual([
      { name: 'color', values: [{ value: 'Black', hex: '#000000' }, { value: 'Blue', hex: '#0000ff' }] },
      { name: 'size', values: [{ value: '128 GB' }, { value: '256 GB' }] },
    ]);
    expect(d.images).toHaveLength(3);
    expect(d.images[2]).toEqual({ id: 'i3', url: 'u3', alt: null, variantId: 'v2' });
    expect(d.specifications).toEqual([{ group: 'General', items: [{ label: 'RAM', value: '8 GB' }] }]);
    expect(d.seller).toEqual({ id: 's1', storeName: 'Store', slug: 'store', ratingAvg: 4.4, joinedAt: '2026-01-01T00:00:00.000Z' });
    expect(d.ratingBreakdown).toEqual({ '1': 0, '2': 0, '3': 0, '4': 3, '5': 7 });
    expect(d.category.breadcrumbs).toEqual([{ name: 'Mobiles', slug: 'mobiles' }]);
    expect(d.updatedAt).toBe('2026-12-20T00:00:00.000Z');
  });

  it('omits options that no variant uses', () => {
    expect(buildOptions([{ color: null, colorHex: null, size: null }])).toEqual([]);
    expect(buildOptions([{ color: null, colorHex: null, size: 'M' }])).toEqual([{ name: 'size', values: [{ value: 'M' }] }]);
  });

  it('sanitises JSON attributes/specs', () => {
    expect(toAttributes({ a: 'x', b: 2, c: { nested: true }, d: null })).toEqual({ a: 'x', b: '2' });
    expect(toAttributes(['x'])).toEqual({});
    expect(toSpecGroups(null)).toEqual([]);
  });
});
