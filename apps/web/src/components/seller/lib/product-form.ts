/**
 * Pure mapping between the seller product editor's string-based draft state and the
 * `productUpsertSchema` payload. Money is converted rupees -> paise through string math.
 */
import { productUpsertSchema, type ProductUpsertInput, type SpecGroup } from '@rshub/shared';
import { issuesToFieldErrors } from './issues';
import { paiseToRupeeInput, parseRupeesToPaise, parseWholeNumber } from './money';
import type { ManagedProductDetail } from './types';

let seq = 0;
/** Stable client-side row key (never sent to the API). */
export function rowKey(prefix = 'r'): string {
  seq += 1;
  return `${prefix}${seq}`;
}

export interface VariantDraft {
  key: string;
  id?: string;
  sku: string;
  title: string;
  color: string;
  colorHex: string;
  size: string;
  price: string;
  mrp: string;
  stock: string;
  /** stock when the form was loaded (edit mode) — used to avoid overwriting units sold meanwhile */
  initialStock?: number;
  weight: string;
  lowStock: string;
  isActive: boolean;
  isDefault: boolean;
  attributes: Record<string, string>;
}

export interface ImageDraft {
  key: string;
  url: string;
  alt: string;
  variantSku: string;
}

export interface SpecItemDraft {
  key: string;
  label: string;
  value: string;
}

export interface SpecGroupDraft {
  key: string;
  group: string;
  items: SpecItemDraft[];
}

export interface ProductDraft {
  title: string;
  description: string;
  categoryId: string;
  brandId: string;
  highlights: string[];
  specifications: SpecGroupDraft[];
  hsnCode: string;
  gstRateBps: string;
  countryOfOrigin: string;
  manufacturerDetails: string;
  warranty: string;
  isCodAvailable: boolean;
  isReturnable: boolean;
  returnWindowDays: string;
  tags: string[];
  searchKeywords: string[];
  metaTitle: string;
  metaDescription: string;
  images: ImageDraft[];
  variants: VariantDraft[];
}

export function emptyVariant(isDefault = false): VariantDraft {
  return {
    key: rowKey('v'),
    sku: '',
    title: '',
    color: '',
    colorHex: '',
    size: '',
    price: '',
    mrp: '',
    stock: '',
    weight: '',
    lowStock: '',
    isActive: true,
    isDefault,
    attributes: {},
  };
}

export function emptySpecGroup(): SpecGroupDraft {
  return { key: rowKey('g'), group: '', items: [{ key: rowKey('i'), label: '', value: '' }] };
}

export function emptyDraft(): ProductDraft {
  return {
    title: '',
    description: '',
    categoryId: '',
    brandId: '',
    highlights: [],
    specifications: [],
    hsnCode: '',
    gstRateBps: '1800',
    countryOfOrigin: 'India',
    manufacturerDetails: '',
    warranty: '',
    isCodAvailable: true,
    isReturnable: true,
    returnWindowDays: '7',
    tags: [],
    searchKeywords: [],
    metaTitle: '',
    metaDescription: '',
    images: [],
    variants: [emptyVariant(true)],
  };
}

export function specsToDraft(specs: SpecGroup[]): SpecGroupDraft[] {
  return specs.map((g) => ({
    key: rowKey('g'),
    group: g.group,
    items: g.items.map((i) => ({ key: rowKey('i'), label: i.label, value: i.value })),
  }));
}

export function draftFromProduct(p: ManagedProductDetail): ProductDraft {
  return {
    title: p.title,
    description: p.description,
    categoryId: p.category.id,
    brandId: p.brand?.id ?? '',
    highlights: [...p.highlights],
    specifications: specsToDraft(p.specifications),
    hsnCode: p.hsnCode,
    gstRateBps: String(p.gstRateBps),
    countryOfOrigin: p.countryOfOrigin,
    manufacturerDetails: p.manufacturerDetails ?? '',
    warranty: p.warranty ?? '',
    isCodAvailable: p.isCodAvailable,
    isReturnable: p.isReturnable,
    returnWindowDays: String(p.returnWindowDays),
    tags: [...p.tags],
    searchKeywords: [...p.searchKeywords],
    metaTitle: p.metaTitle ?? '',
    metaDescription: p.metaDescription ?? '',
    images: [...p.images]
      .sort((a, b) => a.position - b.position)
      .map((i) => ({ key: rowKey('m'), url: i.url, alt: i.alt ?? '', variantSku: i.variantSku ?? '' })),
    variants: [...p.variants]
      .filter((v) => v.isActive)
      .sort((a, b) => a.position - b.position)
      .map((v) => ({
        key: rowKey('v'),
        id: v.id,
        sku: v.sku,
        title: v.title ?? '',
        color: v.color ?? '',
        colorHex: v.colorHex ?? '',
        size: v.size ?? '',
        price: paiseToRupeeInput(v.pricePaise),
        mrp: paiseToRupeeInput(v.mrpPaise),
        stock: String(v.stock),
        initialStock: v.stock,
        weight: v.weightGrams ? String(v.weightGrams) : '',
        lowStock: String(v.lowStockThreshold),
        isActive: v.isActive,
        isDefault: v.isDefault,
        attributes: { ...v.attributes },
      })),
  };
}

const opt = (s: string): string | undefined => {
  const t = s.trim();
  return t === '' ? undefined : t;
};
const nul = (s: string): string | null => {
  const t = s.trim();
  return t === '' ? null : t;
};

export type BuildResult = { ok: true; payload: ProductUpsertInput } | { ok: false; errors: Record<string, string> };

/**
 * Convert the draft to a validated payload. Money / integer parse failures are reported against the
 * same dotted paths the API uses (`variants.0.pricePaise`) so client and server errors land on the
 * same fields.
 */
export function buildProductPayload(d: ProductDraft): BuildResult {
  const errors: Record<string, string> = {};
  const hasDefault = d.variants.some((v) => v.isDefault);

  const variants = d.variants.map((v, i) => {
    const pricePaise = parseRupeesToPaise(v.price);
    const mrpPaise = parseRupeesToPaise(v.mrp);
    const stock = parseWholeNumber(v.stock, 1_000_000);
    if (pricePaise == null) errors[`variants.${i}.pricePaise`] = 'Enter a valid price in rupees';
    if (mrpPaise == null) errors[`variants.${i}.mrpPaise`] = 'Enter a valid MRP in rupees';
    if (stock == null) errors[`variants.${i}.stock`] = 'Enter stock as a whole number';
    let weightGrams: number | undefined;
    if (v.weight.trim() !== '') {
      const w = parseWholeNumber(v.weight, 100_000);
      if (w == null || w < 1) errors[`variants.${i}.weightGrams`] = 'Weight must be 1–100000 g';
      else weightGrams = w;
    }
    let lowStockThreshold: number | undefined;
    if (v.lowStock.trim() !== '') {
      const l = parseWholeNumber(v.lowStock, 10_000);
      if (l == null) errors[`variants.${i}.lowStockThreshold`] = 'Whole number up to 10000';
      else lowStockThreshold = l;
    }
    return {
      ...(v.id ? { id: v.id } : {}),
      sku: v.sku.trim(),
      title: opt(v.title),
      color: nul(v.color),
      colorHex: nul(v.colorHex),
      size: nul(v.size),
      attributes: v.attributes,
      pricePaise: pricePaise ?? 0,
      mrpPaise: mrpPaise ?? 0,
      stock: stock ?? 0,
      lowStockThreshold,
      weightGrams,
      isDefault: hasDefault ? v.isDefault : i === 0,
      isActive: v.isActive,
    };
  });

  const returnWindowDays = parseWholeNumber(d.returnWindowDays, 30);
  if (d.isReturnable && returnWindowDays == null) errors.returnWindowDays = 'Return window must be 0–30 days';
  const gst = Number.parseInt(d.gstRateBps, 10);

  const raw = {
    title: d.title,
    description: d.description,
    categoryId: d.categoryId,
    brandId: d.brandId === '' ? null : d.brandId,
    highlights: d.highlights.map((h) => h.trim()).filter(Boolean),
    specifications: d.specifications
      .map((g) => ({
        group: g.group.trim(),
        items: g.items.map((i) => ({ label: i.label.trim(), value: i.value.trim() })).filter((i) => i.label || i.value),
      }))
      .filter((g) => g.group || g.items.length > 0),
    hsnCode: d.hsnCode,
    gstRateBps: Number.isFinite(gst) ? gst : -1,
    countryOfOrigin: d.countryOfOrigin,
    manufacturerDetails: nul(d.manufacturerDetails),
    warranty: nul(d.warranty),
    isCodAvailable: d.isCodAvailable,
    isReturnable: d.isReturnable,
    returnWindowDays: d.isReturnable ? (returnWindowDays ?? 7) : 0,
    tags: d.tags,
    searchKeywords: d.searchKeywords,
    metaTitle: nul(d.metaTitle),
    metaDescription: nul(d.metaDescription),
    images: d.images.map((m) => ({ url: m.url, alt: opt(m.alt), variantSku: opt(m.variantSku) })),
    variants,
  };

  const parsed = productUpsertSchema.safeParse(raw);
  if (!parsed.success) {
    const zodErrors = issuesToFieldErrors(parsed.error.issues);
    for (const [k, v] of Object.entries(zodErrors)) if (!(k in errors)) errors[k] = v;
  }
  const skus = new Map<string, number>();
  variants.forEach((v, i) => {
    const k = v.sku.toUpperCase();
    if (!k) return;
    if (skus.has(k)) errors[`variants.${i}.sku`] = 'SKU must be unique';
    else skus.set(k, i);
  });
  if (Object.keys(errors).length > 0 || !parsed.success) return { ok: false, errors };
  return { ok: true, payload: parsed.data };
}

/**
 * Stock in PATCH is an absolute set. If the seller didn't touch a variant's stock field, send the
 * freshest server value instead of the (possibly stale) value loaded with the form.
 */
export function reconcileStock(
  variants: ProductUpsertInput['variants'],
  drafts: VariantDraft[],
  fresh: { id: string; stock: number }[],
): ProductUpsertInput['variants'] {
  const freshById = new Map(fresh.map((v) => [v.id, v.stock]));
  return variants.map((v, i) => {
    const d = drafts[i];
    if (!v.id || !d || d.initialStock == null) return v;
    const server = freshById.get(v.id);
    if (server == null) return v;
    return v.stock === d.initialStock ? { ...v, stock: server } : v;
  });
}

/** Move an item within an array (arrow reordering). Out-of-range moves return the same array. */
export function moveItem<T>(arr: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= arr.length || to < 0 || to >= arr.length || from === to) return [...arr];
  const next = [...arr];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x as T);
  return next;
}

/** Map error paths to editor sections (to show badges / scroll to the first invalid section). */
export function sectionForPath(path: string): string {
  const head = path.split('.')[0] ?? '';
  if (['title', 'categoryId', 'brandId'].includes(head)) return 'basics';
  if (['description', 'highlights'].includes(head)) return 'description';
  if (head === 'specifications') return 'specs';
  if (head === 'images') return 'images';
  if (head === 'variants') return 'variants';
  if (['hsnCode', 'gstRateBps', 'countryOfOrigin', 'manufacturerDetails', 'warranty'].includes(head)) return 'tax';
  if (['isCodAvailable', 'isReturnable', 'returnWindowDays'].includes(head)) return 'policies';
  if (['metaTitle', 'metaDescription', 'tags', 'searchKeywords'].includes(head)) return 'seo';
  return 'basics';
}
