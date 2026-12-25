import type { ProductSort } from '@rshub/shared';
import { Prisma } from '../../common/prisma/prisma.service.js';
import { publicProductWhere } from './product-card.js';
import type { ParsedSearch } from './search-text.js';

/**
 * Parameterised SQL fragments for product search & facets. Every user-supplied value is a bound
 * parameter (Prisma.sql template); only whitelisted identifiers/keywords are ever inlined.
 *
 * Fragments assume the FROM clause `PRODUCT_FROM` (aliases: p = Product, s = Seller).
 */
export const PRODUCT_FROM = Prisma.sql`"Product" p JOIN "Seller" s ON s."id" = p."sellerId"`;

/** SQL mirror of `publicProductWhere` (values taken from it so the two can never drift apart). */
export const PUBLIC_PRODUCT_SQL = Prisma.sql`p."status" = ${publicProductWhere.status}::"ProductStatus" AND p."deletedAt" IS NULL AND s."status" = ${publicProductWhere.seller.status}::"SellerStatus"`;

export type TextMode = 'none' | 'fts' | 'trgm';
export type FilterKey = 'text' | 'category' | 'brand' | 'price' | 'rating' | 'discount' | 'inStock' | 'color' | 'size' | 'seller';

export interface ResolvedFilters {
  /** materialised path of the selected category (its whole subtree is included) */
  categoryPath?: string | null;
  brandSlugs: string[];
  minPrice?: number;
  maxPrice?: number;
  rating?: number;
  discount?: number;
  inStock?: boolean;
  colors: string[];
  sizes: string[];
  sellerSlug?: string;
  sellerId?: string;
}

/** websearch syntax (english, stemmed) OR prefix terms (simple) — matches the trigger-built vector. */
export function tsQuery(search: ParsedSearch): Prisma.Sql {
  const web = Prisma.sql`websearch_to_tsquery('english', unaccent(${search.text}::text))`;
  return search.prefixQuery ? Prisma.sql`(${web} || to_tsquery('simple', unaccent(${search.prefixQuery}::text)))` : web;
}

export function textCondition(mode: TextMode, search: ParsedSearch | null): Prisma.Sql | null {
  if (!search || mode === 'none') return null;
  if (mode === 'fts') return Prisma.sql`p."searchVector" @@ ${tsQuery(search)}`;
  // trigram fallback for typos: whole-string similarity OR best-matching-word similarity (both GIN-indexable)
  return Prisma.sql`(p."title" % ${search.text}::text OR ${search.text}::text <% p."title")`;
}

export function filterConditions(f: ResolvedFilters): Partial<Record<Exclude<FilterKey, 'text'>, Prisma.Sql>> {
  const c: Partial<Record<Exclude<FilterKey, 'text'>, Prisma.Sql>> = {};
  if (f.categoryPath) {
    c.category = Prisma.sql`p."categoryId" IN (SELECT cat."id" FROM "Category" cat WHERE cat."path" = ${f.categoryPath}::text OR cat."path" LIKE ${`${f.categoryPath}/%`}::text)`;
  }
  if (f.brandSlugs.length) {
    c.brand = Prisma.sql`p."brandId" IN (SELECT b."id" FROM "Brand" b WHERE b."slug" = ANY(${f.brandSlugs}::text[]))`;
  }
  const price: Prisma.Sql[] = [];
  if (f.minPrice !== undefined) price.push(Prisma.sql`p."minPricePaise" >= ${f.minPrice}::int`);
  if (f.maxPrice !== undefined) price.push(Prisma.sql`p."minPricePaise" <= ${f.maxPrice}::int`);
  if (price.length) c.price = Prisma.join(price, ' AND ');
  if (f.rating !== undefined && f.rating > 0) c.rating = Prisma.sql`p."ratingAvg" >= ${f.rating}::float8`;
  if (f.discount !== undefined && f.discount > 0) c.discount = Prisma.sql`p."discountPercent" >= ${f.discount}::int`;
  if (f.inStock) c.inStock = Prisma.sql`p."totalStock" > 0`;
  if (f.colors.length) {
    c.color = Prisma.sql`EXISTS (SELECT 1 FROM "ProductVariant" v WHERE v."productId" = p."id" AND v."isActive" AND lower(v."color") = ANY(${f.colors}::text[]))`;
  }
  if (f.sizes.length) {
    c.size = Prisma.sql`EXISTS (SELECT 1 FROM "ProductVariant" v WHERE v."productId" = p."id" AND v."isActive" AND lower(v."size") = ANY(${f.sizes}::text[]))`;
  }
  if (f.sellerId) c.seller = Prisma.sql`p."sellerId" = ${f.sellerId}::text`;
  else if (f.sellerSlug) c.seller = Prisma.sql`s."slug" = ${f.sellerSlug}::text`;
  return c;
}

/** `PUBLIC AND <text> AND <filters…>` minus the excluded filter keys (used for disjunctive facets). */
export function whereClause(
  text: Prisma.Sql | null,
  filters: Partial<Record<FilterKey, Prisma.Sql>>,
  exclude: FilterKey[] = [],
): Prisma.Sql {
  const parts: Prisma.Sql[] = [PUBLIC_PRODUCT_SQL];
  if (text && !exclude.includes('text')) parts.push(text);
  for (const [key, sql] of Object.entries(filters) as [FilterKey, Prisma.Sql][]) {
    if (key !== 'text' && !exclude.includes(key)) parts.push(sql);
  }
  return Prisma.join(parts, ' AND ');
}

/** ORDER BY clause for a whitelisted sort (always ends with p."id" for stable pagination). */
export function orderClause(sort: ProductSort, mode: TextMode, search: ParsedSearch | null): Prisma.Sql {
  switch (sort) {
    case 'popular':
      return Prisma.sql`p."soldCount" DESC, p."ratingCount" DESC, p."id" ASC`;
    case 'price_asc':
      return Prisma.sql`p."minPricePaise" ASC, p."id" ASC`;
    case 'price_desc':
      return Prisma.sql`p."minPricePaise" DESC, p."id" ASC`;
    case 'newest':
      return Prisma.sql`COALESCE(p."publishedAt", p."createdAt") DESC, p."id" ASC`;
    case 'rating':
      return Prisma.sql`p."ratingAvg" DESC, p."ratingCount" DESC, p."id" ASC`;
    case 'discount':
      return Prisma.sql`p."discountPercent" DESC, p."soldCount" DESC, p."id" ASC`;
    case 'relevance':
    default:
      if (search && mode === 'fts') {
        return Prisma.sql`ts_rank(p."searchVector", ${tsQuery(search)}) DESC, p."soldCount" DESC, p."id" ASC`;
      }
      if (search && mode === 'trgm') {
        return Prisma.sql`GREATEST(similarity(p."title", ${search.text}::text), word_similarity(${search.text}::text, p."title")) DESC, p."soldCount" DESC, p."id" ASC`;
      }
      return Prisma.sql`p."isFeatured" DESC, p."soldCount" DESC, p."ratingAvg" DESC, COALESCE(p."publishedAt", p."createdAt") DESC, p."id" ASC`;
  }
}
