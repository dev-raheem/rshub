import type { HomeSectionType } from '@rshub/shared';
import { istInputToIso } from './format';
import type { SectionConfig } from './types';

export type SectionField = 'productIds' | 'categoryIds' | 'brandIds' | 'categorySlug' | 'endsAt';
export type ProductSource = 'auto' | 'products' | 'category';

export interface SectionTypeMeta {
  label: string;
  description: string;
  /** which product sources the section supports (empty = no product picker) */
  sources: ProductSource[];
  brandPicker?: boolean;
  categoryPicker?: boolean;
  needsEndsAt?: boolean;
}

/** Mirrors SECTION_CONFIG_SCHEMAS in apps/api/src/modules/cms/cms-schemas.ts. */
export const SECTION_TYPES: Record<HomeSectionType, SectionTypeMeta> = {
  HERO_BANNERS: { label: 'Hero banners', description: 'Rotating HOME_HERO banners (manage them under Banners).', sources: [] },
  PROMO_STRIP: { label: 'Promo strip', description: 'Slim HOME_STRIP promotional banners.', sources: [] },
  DEALS: { label: 'Deals', description: 'Hand-picked products, a category, or automatically the biggest discounts (30%+).', sources: ['auto', 'products', 'category'] },
  FLASH_SALE: { label: 'Flash sale', description: 'Hand-picked products with a countdown. Hidden automatically once it ends.', sources: ['products'], needsEndsAt: true },
  BEST_SELLERS: { label: 'Best sellers', description: 'Top products by units sold, optionally within one category.', sources: ['auto', 'category'] },
  TRENDING: { label: 'Trending', description: 'Most viewed recent launches, optionally within one category.', sources: ['auto', 'category'] },
  NEW_ARRIVALS: { label: 'New arrivals', description: 'Latest published products, optionally within one category.', sources: ['auto', 'category'] },
  RECOMMENDED: { label: 'Recommended for you', description: 'Personalised picks loaded per shopper.', sources: [] },
  TOP_BRANDS: { label: 'Top brands', description: 'Featured brands, or the brands you pick.', sources: [], brandPicker: true },
  FEATURED_CATEGORIES: { label: 'Featured categories', description: 'Top-level categories with images, or the categories you pick.', sources: [], categoryPicker: true },
  RECENTLY_VIEWED: { label: 'Recently viewed', description: 'Each shopper’s own browsing history.', sources: [] },
  PRODUCT_LIST: { label: 'Product list', description: 'Hand-picked products or a whole category.', sources: ['products', 'category'] },
};

export interface SectionDraft {
  limit: string;
  viewAllUrl: string;
  source: ProductSource;
  productIds: string[];
  categorySlug: string;
  categoryIds: string[];
  brandIds: string[];
  /** datetime-local (IST) */
  endsAt: string;
}

export const EMPTY_SECTION_DRAFT: SectionDraft = {
  limit: '',
  viewAllUrl: '',
  source: 'auto',
  productIds: [],
  categorySlug: '',
  categoryIds: [],
  brandIds: [],
  endsAt: '',
};

export function defaultSource(type: HomeSectionType): ProductSource {
  return SECTION_TYPES[type].sources[0] ?? 'auto';
}

export function draftFromConfig(type: HomeSectionType, c: SectionConfig, toLocal: (iso: string) => string): SectionDraft {
  const source: ProductSource = c.productIds?.length ? 'products' : c.categorySlug ? 'category' : defaultSource(type);
  return {
    limit: c.limit != null ? String(c.limit) : '',
    viewAllUrl: c.viewAllUrl ?? '',
    source,
    productIds: c.productIds ?? [],
    categorySlug: c.categorySlug ?? '',
    categoryIds: c.categoryIds ?? [],
    brandIds: c.brandIds ?? [],
    endsAt: c.endsAt ? toLocal(c.endsAt) : '',
  };
}

export const SAFE_URL_RE = /^(\/(?![/\\])\S*|https?:\/\/\S+)$/i;

export type SectionConfigResult = { ok: true; config: SectionConfig } | { ok: false; errors: Partial<Record<keyof SectionDraft, string>> };

/** Build the strict per-type `config` object the API accepts (unknown keys are rejected server side). */
export function buildSectionConfig(type: HomeSectionType, d: SectionDraft, now: Date = new Date()): SectionConfigResult {
  const meta = SECTION_TYPES[type];
  const errors: Partial<Record<keyof SectionDraft, string>> = {};
  const config: SectionConfig = {};
  if (d.limit.trim()) {
    const n = Number(d.limit);
    if (!Number.isInteger(n) || n < 4 || n > 24) errors.limit = 'Show between 4 and 24 items';
    else config.limit = n;
  }
  if (d.viewAllUrl.trim()) {
    if (!SAFE_URL_RE.test(d.viewAllUrl.trim())) errors.viewAllUrl = 'Use a path starting with "/" or an http(s) URL';
    else config.viewAllUrl = d.viewAllUrl.trim();
  }
  const source = meta.sources.includes(d.source) ? d.source : defaultSource(type);
  if (meta.sources.length) {
    if (source === 'products') {
      const ids = [...new Set(d.productIds)];
      if (ids.length === 0) errors.productIds = 'Pick at least one product';
      else if (ids.length > 24) errors.productIds = 'Pick at most 24 products';
      else config.productIds = ids;
    } else if (source === 'category') {
      if (!d.categorySlug) errors.categorySlug = 'Choose a category';
      else config.categorySlug = d.categorySlug;
    }
  }
  if (meta.brandPicker && d.brandIds.length) {
    if (d.brandIds.length > 24) errors.brandIds = 'Pick at most 24 brands';
    else config.brandIds = [...new Set(d.brandIds)];
  }
  if (meta.categoryPicker && d.categoryIds.length) {
    if (d.categoryIds.length > 24) errors.categoryIds = 'Pick at most 24 categories';
    else config.categoryIds = [...new Set(d.categoryIds)];
  }
  if (meta.needsEndsAt) {
    const iso = d.endsAt ? istInputToIso(d.endsAt) : null;
    if (!iso) errors.endsAt = 'Set when the flash sale ends';
    else if (new Date(iso).getTime() <= now.getTime()) errors.endsAt = 'The flash sale must end in the future';
    else config.endsAt = iso;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, config };
}
