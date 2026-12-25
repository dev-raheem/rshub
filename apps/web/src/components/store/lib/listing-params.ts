/**
 * Product listing URL state (search, category, brand and store pages). The URL is the single source
 * of truth: these pure helpers parse `searchParams`, build the GET /products query and produce the
 * hrefs used by filters, chips, sort and pagination. Prices travel in the URL as integer paise,
 * exactly like the API (`minPrice`/`maxPrice`), and are shown to shoppers in rupees.
 */

export const SORT_OPTIONS = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'popular', label: 'Popularity' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
  { value: 'newest', label: 'Newest first' },
  { value: 'rating', label: 'Customer rating' },
  { value: 'discount', label: 'Biggest discount' },
] as const;

export type ListingSort = (typeof SORT_OPTIONS)[number]['value'];

export const RATING_OPTIONS = [4, 3, 2] as const;
export const DISCOUNT_OPTIONS = [10, 25, 40, 50, 60] as const;
export const PAGE_SIZE = 24;

export interface ListingParams {
  q: string;
  category: string;
  brand: string[];
  /** paise */
  minPrice: number | null;
  /** paise */
  maxPrice: number | null;
  rating: number | null;
  discount: number | null;
  inStock: boolean;
  color: string[];
  size: string[];
  sort: ListingSort;
  page: number;
}

export type RawSearchParams = Record<string, string | string[] | undefined>;

const SORT_VALUES = new Set<string>(SORT_OPTIONS.map((s) => s.value));

function first(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v)?.trim() ?? '';
}

function list(v: string | string[] | undefined): string[] {
  const parts = (Array.isArray(v) ? v : v ? [v] : []).flatMap((s) => s.split(','));
  const out: string[] = [];
  for (const p of parts) {
    const t = p.trim().slice(0, 80);
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= 20) break;
  }
  return out;
}

function intOrNull(v: string, min: number, max: number): number | null {
  if (!/^\d+(\.\d+)?$/.test(v)) return null;
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

export function defaultSort(q: string): ListingSort {
  return q ? 'relevance' : 'popular';
}

export function parseListingParams(raw: RawSearchParams): ListingParams {
  const q = first(raw.q).slice(0, 120);
  const sortRaw = first(raw.sort);
  const minPrice = intOrNull(first(raw.minPrice), 0, 2_000_000_000);
  let maxPrice = intOrNull(first(raw.maxPrice), 0, 2_000_000_000);
  if (minPrice !== null && maxPrice !== null && maxPrice < minPrice) maxPrice = null;
  const inStockRaw = first(raw.inStock).toLowerCase();
  return {
    q,
    category: first(raw.category).toLowerCase().slice(0, 80),
    brand: list(raw.brand).map((b) => b.toLowerCase()),
    minPrice,
    maxPrice,
    rating: intOrNull(first(raw.rating), 1, 5),
    discount: intOrNull(first(raw.discount), 1, 90),
    inStock: inStockRaw === 'true' || inStockRaw === '1',
    color: list(raw.color),
    size: list(raw.size),
    sort: SORT_VALUES.has(sortRaw) ? (sortRaw as ListingSort) : defaultSort(q),
    page: intOrNull(first(raw.page), 1, 1000) ?? 1,
  };
}

/** Values fixed by the route itself (e.g. /c/[slug] fixes category, /brand/[slug] fixes brand). */
export interface FixedFilters {
  category?: string;
  brand?: string;
}

/** Query string for GET /products (or /stores/:slug/products). Only meaningful values are sent. */
export function toApiQueryString(p: ListingParams, fixed: FixedFilters = {}, pageSize = PAGE_SIZE): string {
  const sp = new URLSearchParams();
  if (p.q) sp.set('q', p.q);
  const category = fixed.category ?? p.category;
  if (category) sp.set('category', category);
  const brands = fixed.brand ? [fixed.brand] : p.brand;
  for (const b of brands) sp.append('brand', b);
  if (p.minPrice !== null) sp.set('minPrice', String(p.minPrice));
  if (p.maxPrice !== null) sp.set('maxPrice', String(p.maxPrice));
  if (p.rating !== null) sp.set('rating', String(p.rating));
  if (p.discount !== null) sp.set('discount', String(p.discount));
  if (p.inStock) sp.set('inStock', 'true');
  for (const c of p.color) sp.append('color', c);
  for (const s of p.size) sp.append('size', s);
  sp.set('sort', p.sort);
  sp.set('page', String(p.page));
  sp.set('pageSize', String(pageSize));
  return sp.toString();
}

/** The browser URL (path + query) for a listing state. Defaults are omitted to keep URLs clean. */
export function listingHref(basePath: string, p: ListingParams): string {
  const sp = new URLSearchParams();
  if (p.q) sp.set('q', p.q);
  if (p.category) sp.set('category', p.category);
  for (const b of p.brand) sp.append('brand', b);
  if (p.minPrice !== null) sp.set('minPrice', String(p.minPrice));
  if (p.maxPrice !== null) sp.set('maxPrice', String(p.maxPrice));
  if (p.rating !== null) sp.set('rating', String(p.rating));
  if (p.discount !== null) sp.set('discount', String(p.discount));
  if (p.inStock) sp.set('inStock', 'true');
  for (const c of p.color) sp.append('color', c);
  for (const s of p.size) sp.append('size', s);
  if (p.sort !== defaultSort(p.q)) sp.set('sort', p.sort);
  if (p.page > 1) sp.set('page', String(p.page));
  const qs = sp.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

type ListKey = 'brand' | 'color' | 'size';

/** Apply a change; every filter change resets to page 1 (pagination passes `page` explicitly). */
export function updateParams(p: ListingParams, changes: Partial<ListingParams>): ListingParams {
  const next = { ...p, ...changes };
  if (!('page' in changes)) next.page = 1;
  return next;
}

export function toggleListValue(p: ListingParams, key: ListKey, value: string): ListingParams {
  const cur = p[key];
  const v = key === 'brand' ? value.toLowerCase() : value;
  const has = cur.some((x) => x.toLowerCase() === v.toLowerCase());
  return updateParams(p, { [key]: has ? cur.filter((x) => x.toLowerCase() !== v.toLowerCase()) : [...cur, v] } as Partial<ListingParams>);
}

/** true when anything beyond the query/sort/page is applied (used for noindex + "Clear all"). */
export function hasFilters(p: ListingParams): boolean {
  return (
    !!p.category ||
    p.brand.length > 0 ||
    p.minPrice !== null ||
    p.maxPrice !== null ||
    p.rating !== null ||
    p.discount !== null ||
    p.inStock ||
    p.color.length > 0 ||
    p.size.length > 0
  );
}

export function clearFilters(p: ListingParams): ListingParams {
  return { ...p, category: '', brand: [], minPrice: null, maxPrice: null, rating: null, discount: null, inStock: false, color: [], size: [], page: 1 };
}

export interface FilterChip {
  key: string;
  label: string;
  next: ListingParams;
}

/** Whole rupees, Indian grouping, for compact chip labels. */
export function rupeeLabel(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
}

/** Active filter chips with the state that removes each one. Names resolve through facet lookups. */
export function activeChips(
  p: ListingParams,
  names: { categories?: Map<string, string>; brands?: Map<string, string> } = {},
): FilterChip[] {
  const chips: FilterChip[] = [];
  if (p.category) chips.push({ key: `category:${p.category}`, label: names.categories?.get(p.category) ?? p.category, next: updateParams(p, { category: '' }) });
  for (const b of p.brand) chips.push({ key: `brand:${b}`, label: names.brands?.get(b) ?? b, next: toggleListValue(p, 'brand', b) });
  if (p.minPrice !== null || p.maxPrice !== null) {
    const label =
      p.minPrice !== null && p.maxPrice !== null
        ? `${rupeeLabel(p.minPrice)} – ${rupeeLabel(p.maxPrice)}`
        : p.minPrice !== null
          ? `Over ${rupeeLabel(p.minPrice)}`
          : `Under ${rupeeLabel(p.maxPrice!)}`;
    chips.push({ key: 'price', label, next: updateParams(p, { minPrice: null, maxPrice: null }) });
  }
  if (p.rating !== null) chips.push({ key: 'rating', label: `${p.rating}★ & above`, next: updateParams(p, { rating: null }) });
  if (p.discount !== null) chips.push({ key: 'discount', label: `${p.discount}% off or more`, next: updateParams(p, { discount: null }) });
  if (p.inStock) chips.push({ key: 'inStock', label: 'In stock', next: updateParams(p, { inStock: false }) });
  for (const c of p.color) chips.push({ key: `color:${c}`, label: c, next: toggleListValue(p, 'color', c) });
  for (const s of p.size) chips.push({ key: `size:${s}`, label: `Size ${s}`, next: toggleListValue(p, 'size', s) });
  return chips;
}

/**
 * Parse a rupee amount typed by a shopper ("1,499", "₹ 2000", "999.50") into paise.
 * Returns null for empty input and NaN for invalid input.
 */
export function rupeesInputToPaise(input: string): number | null {
  const cleaned = input.replace(/[₹,\s]/g, '');
  if (!cleaned) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return Number.NaN;
  return Math.round(Number(cleaned) * 100);
}

export function paiseToRupeesInput(paise: number | null): string {
  if (paise === null) return '';
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}

/** "Showing 25–48 of 1,240 results" numbers. */
export function resultRange(page: number, pageSize: number, total: number): { from: number; to: number } {
  if (total === 0) return { from: 0, to: 0 };
  const from = (page - 1) * pageSize + 1;
  return { from: Math.min(from, total), to: Math.min(page * pageSize, total) };
}
