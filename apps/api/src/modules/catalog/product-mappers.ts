import { LIMITS, type ProductDetail, type ProductVariant, type SpecGroup } from '@rshub/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import type { ManagedImageView, ManagedProductDetail, ManagedProductListItem, ManagedVariantView } from './catalog.dto.js';
import { type CardContext, productCardSelect, type ProductCardRow, toProductCard } from './product-card.js';

// ── JSON sanitisers ──────────────────────────────────────────────────────────
export function toSpecGroups(json: unknown): SpecGroup[] {
  if (!Array.isArray(json)) return [];
  const out: SpecGroup[] = [];
  for (const g of json) {
    if (!g || typeof g !== 'object') continue;
    const group = (g as { group?: unknown }).group;
    const items = (g as { items?: unknown }).items;
    if (typeof group !== 'string' || !Array.isArray(items)) continue;
    out.push({
      group,
      items: items
        .filter((i): i is { label: unknown; value: unknown } => !!i && typeof i === 'object')
        .filter((i) => typeof i.label === 'string' && (typeof i.value === 'string' || typeof i.value === 'number'))
        .map((i) => ({ label: String(i.label), value: String(i.value) })),
    });
  }
  return out;
}

export function toAttributes(json: unknown): Record<string, string> {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(json as Record<string, unknown>)) {
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') out[k] = String(v);
  }
  return out;
}

export function discountOf(pricePaise: number, mrpPaise: number): number {
  const mrp = Math.max(mrpPaise, pricePaise);
  return mrp > pricePaise ? Math.floor(((mrp - pricePaise) / mrp) * 100) : 0;
}

// ── public product detail ────────────────────────────────────────────────────
export const productDetailSelect = {
  ...productCardSelect,
  sellerId: true,
  description: true,
  highlights: true,
  specifications: true,
  isReturnable: true,
  returnWindowDays: true,
  warranty: true,
  countryOfOrigin: true,
  manufacturerDetails: true,
  metaTitle: true,
  metaDescription: true,
  tags: true,
  updatedAt: true,
  images: {
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, url: true, alt: true, variantId: true },
  },
  variants: {
    where: { isActive: true },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    select: {
      id: true,
      sku: true,
      title: true,
      color: true,
      colorHex: true,
      size: true,
      attributes: true,
      pricePaise: true,
      mrpPaise: true,
      isDefault: true,
      inventory: { select: { stock: true } },
    },
  },
  category: { select: { id: true, name: true, slug: true, path: true } },
  seller: { select: { id: true, storeName: true, slug: true, ratingAvg: true, createdAt: true } },
} satisfies Prisma.ProductSelect;

export type ProductDetailRow = Prisma.ProductGetPayload<{ select: typeof productDetailSelect }>;

export type RatingBreakdown = ProductDetail['ratingBreakdown'];

export function ratingBreakdown(groups: { rating: number; count: number }[]): RatingBreakdown {
  const out: RatingBreakdown = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
  for (const g of groups) {
    const key = String(g.rating) as keyof RatingBreakdown;
    if (key in out) out[key] += g.count;
  }
  return out;
}

/** Same ordering as productCardSelect.variants: default first, then cheapest. */
function cardVariant<T extends { isDefault: boolean; pricePaise: number }>(variants: T[]): T | undefined {
  return [...variants].sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.pricePaise - b.pricePaise)[0];
}

export function toPublicVariant(v: ProductDetailRow['variants'][number]): ProductVariant {
  const stock = Math.max(0, v.inventory?.stock ?? 0);
  return {
    id: v.id,
    sku: v.sku,
    title: v.title,
    color: v.color,
    colorHex: v.colorHex,
    size: v.size,
    attributes: toAttributes(v.attributes),
    pricePaise: v.pricePaise,
    mrpPaise: Math.max(v.mrpPaise, v.pricePaise),
    discountPercent: discountOf(v.pricePaise, v.mrpPaise),
    inStock: stock > 0,
    availableQty: Math.min(stock, LIMITS.maxQtyPerLine),
    isDefault: v.isDefault,
  };
}

/** Color then size options, values in variant order; colour hex = first non-null hex for that colour. */
export function buildOptions(variants: { color: string | null; colorHex: string | null; size: string | null }[]): ProductDetail['options'] {
  const colors = new Map<string, string | null>();
  const sizes: string[] = [];
  for (const v of variants) {
    if (v.color) {
      if (!colors.has(v.color)) colors.set(v.color, v.colorHex ?? null);
      else if (!colors.get(v.color) && v.colorHex) colors.set(v.color, v.colorHex);
    }
    if (v.size && !sizes.includes(v.size)) sizes.push(v.size);
  }
  const options: ProductDetail['options'] = [];
  if (colors.size) options.push({ name: 'color', values: Array.from(colors, ([value, hex]) => ({ value, hex })) });
  if (sizes.length) options.push({ name: 'size', values: sizes.map((value) => ({ value })) });
  return options;
}

export function toProductDetail(
  row: ProductDetailRow,
  ctx: CardContext,
  extra: { breadcrumbs: { name: string; slug: string }[]; ratingBreakdown: RatingBreakdown },
): ProductDetail {
  const cv = cardVariant(row.variants);
  const cardRow: ProductCardRow = {
    ...row,
    images: row.images.slice(0, 2).map((i) => ({ url: i.url })),
    variants: cv ? [{ id: cv.id, pricePaise: cv.pricePaise, mrpPaise: cv.mrpPaise }] : [],
  };
  const card = toProductCard(cardRow, ctx);
  return {
    ...card,
    description: row.description,
    highlights: row.highlights,
    specifications: toSpecGroups(row.specifications),
    images: row.images.map((i) => ({ id: i.id, url: i.url, alt: i.alt, variantId: i.variantId })),
    variants: row.variants.map(toPublicVariant),
    options: buildOptions(row.variants),
    category: { id: row.category.id, name: row.category.name, slug: row.category.slug, breadcrumbs: extra.breadcrumbs },
    seller: {
      id: row.seller.id,
      storeName: row.seller.storeName,
      slug: row.seller.slug,
      ratingAvg: row.seller.ratingAvg === null ? null : Math.round(row.seller.ratingAvg * 10) / 10,
      joinedAt: row.seller.createdAt.toISOString(),
    },
    isReturnable: row.isReturnable,
    returnWindowDays: row.returnWindowDays,
    warranty: row.warranty,
    countryOfOrigin: row.countryOfOrigin,
    manufacturerDetails: row.manufacturerDetails,
    ratingBreakdown: extra.ratingBreakdown,
    metaTitle: row.metaTitle,
    metaDescription: row.metaDescription,
    tags: row.tags,
    updatedAt: row.updatedAt.toISOString(),
  };
}

// ── seller / admin product management ────────────────────────────────────────
const managedVariantSelect = {
  id: true,
  sku: true,
  title: true,
  color: true,
  colorHex: true,
  size: true,
  attributes: true,
  pricePaise: true,
  mrpPaise: true,
  weightGrams: true,
  isDefault: true,
  isActive: true,
  position: true,
  inventory: { select: { stock: true, lowStockThreshold: true } },
} satisfies Prisma.ProductVariantSelect;

export const managedListSelect = {
  id: true,
  title: true,
  slug: true,
  status: true,
  rejectionReason: true,
  isFeatured: true,
  minPricePaise: true,
  mrpPaise: true,
  discountPercent: true,
  totalStock: true,
  soldCount: true,
  viewCount: true,
  ratingAvg: true,
  ratingCount: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
  category: { select: { id: true, name: true, slug: true } },
  brand: { select: { id: true, name: true, slug: true } },
  seller: { select: { id: true, storeName: true, slug: true, status: true } },
  images: { orderBy: [{ position: 'asc' }, { createdAt: 'asc' }], take: 1, select: { url: true } },
  variants: { orderBy: [{ position: 'asc' }, { createdAt: 'asc' }], select: managedVariantSelect },
} satisfies Prisma.ProductSelect;

export const managedDetailSelect = {
  ...managedListSelect,
  sellerId: true,
  categoryId: true,
  brandId: true,
  description: true,
  highlights: true,
  specifications: true,
  hsnCode: true,
  gstRateBps: true,
  countryOfOrigin: true,
  manufacturerDetails: true,
  warranty: true,
  isCodAvailable: true,
  isReturnable: true,
  returnWindowDays: true,
  tags: true,
  searchKeywords: true,
  metaTitle: true,
  metaDescription: true,
  images: {
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, url: true, alt: true, position: true, variantId: true },
  },
} satisfies Prisma.ProductSelect;

export type ManagedListRow = Prisma.ProductGetPayload<{ select: typeof managedListSelect }>;
export type ManagedDetailRow = Prisma.ProductGetPayload<{ select: typeof managedDetailSelect }>;
type ManagedVariantRow = ManagedListRow['variants'][number];

export function toManagedVariant(v: ManagedVariantRow): ManagedVariantView {
  const stock = v.inventory?.stock ?? 0;
  const lowStockThreshold = v.inventory?.lowStockThreshold ?? 5;
  return {
    id: v.id,
    sku: v.sku,
    title: v.title,
    color: v.color,
    colorHex: v.colorHex,
    size: v.size,
    attributes: toAttributes(v.attributes),
    pricePaise: v.pricePaise,
    mrpPaise: v.mrpPaise,
    weightGrams: v.weightGrams,
    isDefault: v.isDefault,
    isActive: v.isActive,
    position: v.position,
    stock,
    lowStockThreshold,
    isLowStock: stock <= lowStockThreshold,
  };
}

function managedBase(p: Omit<ManagedListRow, 'images'>, imageUrl: string | null): ManagedProductListItem {
  return {
    id: p.id,
    title: p.title,
    slug: p.slug,
    status: p.status,
    rejectionReason: p.rejectionReason,
    isFeatured: p.isFeatured,
    category: p.category,
    brand: p.brand,
    seller: p.seller,
    imageUrl,
    minPricePaise: p.minPricePaise,
    mrpPaise: p.mrpPaise,
    discountPercent: p.discountPercent,
    totalStock: p.totalStock,
    soldCount: p.soldCount,
    viewCount: p.viewCount,
    ratingAvg: Math.round(p.ratingAvg * 10) / 10,
    ratingCount: p.ratingCount,
    publishedAt: p.publishedAt?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    variants: p.variants.map(toManagedVariant),
  };
}

export function toManagedListItem(p: ManagedListRow): ManagedProductListItem {
  return managedBase(p, p.images[0]?.url ?? null);
}

export function toManagedDetail(p: ManagedDetailRow): ManagedProductDetail {
  const skuById = new Map(p.variants.map((v) => [v.id, v.sku]));
  const images: ManagedImageView[] = p.images.map((i) => ({
    id: i.id,
    url: i.url,
    alt: i.alt,
    position: i.position,
    variantId: i.variantId,
    variantSku: i.variantId ? (skuById.get(i.variantId) ?? null) : null,
  }));
  return {
    ...managedBase(p, p.images[0]?.url ?? null),
    description: p.description,
    highlights: p.highlights,
    specifications: toSpecGroups(p.specifications),
    hsnCode: p.hsnCode,
    gstRateBps: p.gstRateBps,
    countryOfOrigin: p.countryOfOrigin,
    manufacturerDetails: p.manufacturerDetails,
    warranty: p.warranty,
    isCodAvailable: p.isCodAvailable,
    isReturnable: p.isReturnable,
    returnWindowDays: p.returnWindowDays,
    tags: p.tags,
    searchKeywords: p.searchKeywords,
    metaTitle: p.metaTitle,
    metaDescription: p.metaDescription,
    images,
  };
}
