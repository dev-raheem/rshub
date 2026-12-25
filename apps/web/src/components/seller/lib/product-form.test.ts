import { describe, expect, it } from 'vitest';
import { buildProductPayload, emptyDraft, moveItem, reconcileStock, sectionForPath, type ProductDraft } from './product-form';

function validDraft(): ProductDraft {
  const d = emptyDraft();
  d.title = 'Cotton Kurta for Men';
  d.description = 'A breathable pure cotton kurta for daily wear and festive occasions.';
  d.categoryId = 'cat1';
  d.hsnCode = '6205';
  d.gstRateBps = '500';
  d.images = [{ key: 'm1', url: 'http://localhost:4000/media/x.webp', alt: 'Front', variantSku: '' }];
  d.variants = [{ ...d.variants[0]!, sku: 'KURTA-M', price: '799.99', mrp: '1,299', stock: '25', weight: '300' }];
  return d;
}

describe('buildProductPayload', () => {
  it('converts rupees to exact paise', () => {
    const r = buildProductPayload(validDraft());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.payload.variants[0]).toMatchObject({ sku: 'KURTA-M', pricePaise: 79999, mrpPaise: 129900, stock: 25, weightGrams: 300, isDefault: true });
    expect(r.payload.gstRateBps).toBe(500);
    expect(r.payload.brandId).toBeNull();
  });
  it('reports money and schema errors on API paths', () => {
    const d = validDraft();
    d.variants[0]!.price = 'abc';
    d.title = 'abc';
    d.images = [];
    const r = buildProductPayload(d);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors['variants.0.pricePaise']).toBeTruthy();
    expect(r.errors.title).toBeTruthy();
    expect(r.errors.images).toBeTruthy();
  });
  it('flags MRP below price and duplicate SKUs', () => {
    const d = validDraft();
    d.variants[0]!.mrp = '500';
    d.variants.push({ ...d.variants[0]!, key: 'v2', mrp: '900', isDefault: false });
    const r = buildProductPayload(d);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors['variants.0.mrpPaise']).toMatch(/MRP/);
    expect(r.errors['variants.1.sku']).toMatch(/unique/);
  });
  it('drops empty spec rows and highlights', () => {
    const d = validDraft();
    d.highlights = ['  Soft fabric ', ''];
    d.specifications = [{ key: 'g', group: 'Fabric', items: [{ key: 'i', label: 'Material', value: 'Cotton' }, { key: 'j', label: '', value: '' }] }];
    const r = buildProductPayload(d);
    expect(r.ok && r.payload.highlights).toEqual(['Soft fabric']);
    expect(r.ok && r.payload.specifications).toEqual([{ group: 'Fabric', items: [{ label: 'Material', value: 'Cotton' }] }]);
  });
});

describe('reconcileStock', () => {
  it('keeps fresh server stock for untouched variants', () => {
    const drafts = [
      { initialStock: 10, stock: '10' },
      { initialStock: 5, stock: '50' },
    ] as never;
    const out = reconcileStock(
      [
        { id: 'a', sku: 'A', stock: 10, pricePaise: 100, mrpPaise: 100, attributes: {} },
        { id: 'b', sku: 'B', stock: 50, pricePaise: 100, mrpPaise: 100, attributes: {} },
      ],
      drafts,
      [
        { id: 'a', stock: 7 },
        { id: 'b', stock: 3 },
      ],
    );
    expect(out.map((v) => v.stock)).toEqual([7, 50]);
  });
});

describe('helpers', () => {
  it('moves items', () => {
    expect(moveItem([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    expect(moveItem([1, 2, 3], 0, 5)).toEqual([1, 2, 3]);
  });
  it('maps paths to sections', () => {
    expect(sectionForPath('variants.2.sku')).toBe('variants');
    expect(sectionForPath('metaTitle')).toBe('seo');
  });
});
