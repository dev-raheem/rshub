import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { SearchFacets, SearchResult } from '@rshub/shared';
import { paginated, skipTake } from '../../common/http/pagination.js';
import { Prisma, PrismaService, type Tx } from '../../common/prisma/prisma.service.js';
import { CatalogCacheService } from './catalog-cache.service.js';
import { CatalogCardsService } from './catalog-cards.service.js';
import type { SearchSuggestions } from './catalog.dto.js';
import type { CatalogSearchInput } from './catalog.schemas.js';
import {
  type FilterKey,
  filterConditions,
  orderClause,
  PRODUCT_FROM,
  PUBLIC_PRODUCT_SQL,
  textCondition,
  type TextMode,
  tsQuery,
  whereClause,
} from './search-sql.js';
import { applyCorrections, escapeLike, type ParsedSearch, parseSearch } from './search-text.js';

/** below this many results we look for a spelling suggestion */
const FEW_RESULTS = 5;
const FACET_LIMIT = 30;
const OPTION_FACET_LIMIT = 50;
/** pg_trgm thresholds used (transaction-locally) for the typo fallback & suggestions */
const TRGM_SIMILARITY = '0.25';
const TRGM_WORD_SIMILARITY = '0.4';
const WORD_CORRECTION_MIN_SIMILARITY = 0.25;
const SUGGEST_TTL_SECONDS = 60;

type Db = Tx;

interface RawResult {
  total: number;
  ids: string[];
  facets: SearchFacets;
  didYouMean: string | null;
}

/**
 * Product search & listing over the trigger-maintained Product.searchVector:
 *  - FTS: websearch_to_tsquery('english') OR prefix to_tsquery('simple') (partial words), ts_rank ordering
 *  - typo fallback: pg_trgm (title % q OR q <% title) when FTS matches nothing
 *  - disjunctive facets (each option facet ignores its own filter), price range ignores the price filter
 *  - "did you mean" from trigram similarity against nearby titles + brand/category names
 */
@Injectable()
export class SearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cards: CatalogCardsService,
    private readonly cache: CatalogCacheService,
  ) {}

  async search(input: CatalogSearchInput, scope: { sellerId?: string } = {}): Promise<SearchResult> {
    const page = { page: input.page, pageSize: input.pageSize };
    const search = parseSearch(input.q);

    let categoryPath: string | null = null;
    if (input.category) {
      const cat = await this.prisma.category.findUnique({ where: { slug: input.category }, select: { path: true, isActive: true } });
      if (!cat || !cat.isActive) return emptyResult(page);
      categoryPath = cat.path;
    }
    const filters = filterConditions({
      categoryPath,
      brandSlugs: input.brand,
      minPrice: input.minPrice,
      maxPrice: input.maxPrice,
      rating: input.rating,
      discount: input.discount,
      inStock: input.inStock,
      colors: input.color,
      sizes: input.size,
      sellerId: scope.sellerId,
      sellerSlug: scope.sellerId ? undefined : input.seller,
    });

    const raw = search
      ? await this.prisma.$transaction(
          async (tx) => {
            await this.useTrigramThresholds(tx);
            return this.run(tx, input, search, filters, page);
          },
          { timeout: 15_000, maxWait: 5_000 },
        )
      : await this.run(this.prisma, input, null, filters, page);

    const items = await this.cards.byIds(raw.ids);
    return { ...paginated(items, raw.total, page), facets: raw.facets, didYouMean: raw.didYouMean };
  }

  private async run(
    db: Db,
    input: CatalogSearchInput,
    search: ParsedSearch | null,
    filters: Partial<Record<FilterKey, Prisma.Sql>>,
    page: { page: number; pageSize: number },
  ): Promise<RawResult> {
    let mode: TextMode = search ? 'fts' : 'none';
    let total = await this.count(db, whereClause(textCondition(mode, search), filters));
    if (search && total === 0) {
      mode = 'trgm';
      total = await this.count(db, whereClause(textCondition(mode, search), filters));
    }
    const text = textCondition(mode, search);
    const { skip, take } = skipTake(page);
    const [idRows, facets] = await runAll(
      this.isPool(db),
      () =>
        total > skip
          ? db.$queryRaw<{ id: string }[]>`
            SELECT p."id" FROM ${PRODUCT_FROM}
            WHERE ${whereClause(text, filters)}
            ORDER BY ${orderClause(input.sort, mode, search)}
            LIMIT ${take}::int OFFSET ${skip}::int`
          : Promise.resolve([]),
      () => this.facets(db, text, filters),
    );
    const didYouMean = search && (mode === 'trgm' || total < FEW_RESULTS) ? await this.didYouMean(db, search) : null;
    return { total, ids: idRows.map((r) => r.id), facets, didYouMean };
  }

  /** The pool client can run queries concurrently; a transaction client has a single connection. */
  private isPool(db: Db): boolean {
    return db === (this.prisma as unknown as Db);
  }

  private async useTrigramThresholds(tx: Db): Promise<void> {
    await tx.$executeRaw`SELECT set_config('pg_trgm.similarity_threshold', ${TRGM_SIMILARITY}::text, true), set_config('pg_trgm.word_similarity_threshold', ${TRGM_WORD_SIMILARITY}::text, true)`;
  }

  private async count(db: Db, where: Prisma.Sql): Promise<number> {
    const rows = await db.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int AS n FROM ${PRODUCT_FROM} WHERE ${where}`;
    return rows[0]?.n ?? 0;
  }

  private async facets(db: Db, text: Prisma.Sql | null, filters: Partial<Record<FilterKey, Prisma.Sql>>): Promise<SearchFacets> {
    const [categories, brands, colors, sizes, price] = await runAll(
      this.isPool(db),
      () => db.$queryRaw<{ slug: string; name: string; count: number }[]>`
        SELECT c."slug", c."name", COUNT(*)::int AS "count"
        FROM ${PRODUCT_FROM} JOIN "Category" c ON c."id" = p."categoryId"
        WHERE ${whereClause(text, filters)}
        GROUP BY c."id", c."slug", c."name"
        ORDER BY "count" DESC, c."name" ASC LIMIT ${FACET_LIMIT}::int`,
      () => db.$queryRaw<{ slug: string; name: string; count: number }[]>`
        SELECT b."slug", b."name", COUNT(*)::int AS "count"
        FROM ${PRODUCT_FROM} JOIN "Brand" b ON b."id" = p."brandId"
        WHERE ${whereClause(text, filters, ['brand'])}
        GROUP BY b."id", b."slug", b."name"
        ORDER BY "count" DESC, b."name" ASC LIMIT ${OPTION_FACET_LIMIT}::int`,
      () => this.optionFacet(db, Prisma.sql`v."color"`, whereClause(text, filters, ['color'])),
      () => this.optionFacet(db, Prisma.sql`v."size"`, whereClause(text, filters, ['size'])),
      () => db.$queryRaw<{ minPaise: number; maxPaise: number }[]>`
        SELECT COALESCE(MIN(p."minPricePaise"), 0)::int AS "minPaise", COALESCE(MAX(p."minPricePaise"), 0)::int AS "maxPaise"
        FROM ${PRODUCT_FROM} WHERE ${whereClause(text, filters, ['price'])}`,
    );
    return { categories, brands, colors, sizes, price: price[0] ?? { minPaise: 0, maxPaise: 0 } };
  }

  /** Distinct active-variant option values (case-insensitive), counting products not variants. */
  private optionFacet(db: Db, column: Prisma.Sql, where: Prisma.Sql) {
    return db.$queryRaw<{ value: string; count: number }[]>`
      SELECT MIN(${column}) AS "value", COUNT(DISTINCT p."id")::int AS "count"
      FROM ${PRODUCT_FROM}
      JOIN "ProductVariant" v ON v."productId" = p."id" AND v."isActive" AND ${column} IS NOT NULL AND btrim(${column}) <> ''
      WHERE ${where}
      GROUP BY lower(${column})
      ORDER BY "count" DESC, "value" ASC LIMIT ${OPTION_FACET_LIMIT}::int`;
  }

  /**
   * Per-word spelling correction. Words that already prefix-match some public product are kept;
   * unknown words are replaced by the most similar term from titles near the query (trigram index)
   * or from active brand/category names. Requires the transaction-local trigram thresholds.
   */
  private async didYouMean(db: Db, search: ParsedSearch): Promise<string | null> {
    const words = search.words.filter((w) => w.length >= 3 && !/^\d+$/.test(w));
    if (words.length === 0) return null;
    const rows = await db.$queryRaw<{ word: string; known: boolean; best: string | null }[]>`
      WITH cand AS (
        SELECT p."title" FROM ${PRODUCT_FROM}
        WHERE ${PUBLIC_PRODUCT_SQL} AND (p."title" % ${search.text}::text OR ${search.text}::text <% p."title")
        ORDER BY word_similarity(${search.text}::text, p."title") DESC
        LIMIT 20
      ), vocab AS (
        SELECT DISTINCT lower(w) AS term FROM cand, regexp_split_to_table(unaccent(cand."title"), '[^[:alnum:]]+') AS w
        WHERE length(w) >= 2
        UNION SELECT lower(unaccent(b."name")) FROM "Brand" b WHERE b."isActive"
        UNION SELECT lower(unaccent(c."name")) FROM "Category" c WHERE c."isActive"
      )
      SELECT t.word,
        EXISTS (
          SELECT 1 FROM ${PRODUCT_FROM}
          WHERE ${PUBLIC_PRODUCT_SQL} AND p."searchVector" @@ to_tsquery('simple', quote_literal(unaccent(t.word)) || ':*')
        ) AS known,
        (SELECT v.term FROM vocab v
          WHERE similarity(v.term, t.word) >= ${WORD_CORRECTION_MIN_SIMILARITY}::float8
          ORDER BY similarity(v.term, t.word) DESC, length(v.term) ASC LIMIT 1) AS best
      FROM unnest(${words}::text[]) AS t(word)`;
    const corrections = new Map<string, string | null>();
    for (const r of rows) corrections.set(r.word, r.known ? r.word : r.best);
    return applyCorrections(search.words, corrections);
  }

  /** Autocomplete: up to 6 products, 3 categories, 3 brands. Cached briefly per normalised query. */
  async suggest(q: string): Promise<SearchSuggestions> {
    const search = parseSearch(q);
    if (!search) return { products: [], categories: [], brands: [] };
    const key = `suggest:${createHash('sha1').update(search.text.toLowerCase()).digest('hex')}`;
    return this.cache.remember(key, SUGGEST_TTL_SECONDS, async () => {
      const lower = search.text.toLowerCase();
      const startsWith = `${escapeLike(lower)}%`;
      const wordStartsWith = `% ${escapeLike(lower)}%`;
      const [products, categories, brands] = await Promise.all([
        this.suggestProducts(search),
        this.prisma.$queryRaw<{ name: string; slug: string }[]>`
          SELECT c."name", c."slug" FROM "Category" c
          WHERE c."isActive"
            AND NOT EXISTS (SELECT 1 FROM "Category" a WHERE NOT a."isActive" AND c."path" LIKE a."path" || '/%')
            AND (lower(unaccent(c."name")) LIKE unaccent(${startsWith}::text)
              OR lower(unaccent(c."name")) LIKE unaccent(${wordStartsWith}::text)
              OR similarity(c."name", ${search.text}::text) >= 0.3)
          ORDER BY (lower(unaccent(c."name")) LIKE unaccent(${startsWith}::text)) DESC,
            similarity(c."name", ${search.text}::text) DESC, c."sortOrder" ASC, c."name" ASC
          LIMIT 3`,
        this.prisma.$queryRaw<{ name: string; slug: string; logoUrl: string | null }[]>`
          SELECT b."name", b."slug", b."logoUrl" FROM "Brand" b
          WHERE b."isActive"
            AND (lower(unaccent(b."name")) LIKE unaccent(${startsWith}::text)
              OR lower(unaccent(b."name")) LIKE unaccent(${wordStartsWith}::text)
              OR similarity(b."name", ${search.text}::text) >= 0.3)
          ORDER BY (lower(unaccent(b."name")) LIKE unaccent(${startsWith}::text)) DESC,
            similarity(b."name", ${search.text}::text) DESC, b."name" ASC
          LIMIT 3`,
      ]);
      return { products, categories, brands };
    });
  }

  private async suggestProducts(search: ParsedSearch): Promise<SearchSuggestions['products']> {
    const select = Prisma.sql`
      SELECT p."id", p."title", p."slug",
        (SELECT i."url" FROM "ProductImage" i WHERE i."productId" = p."id" ORDER BY i."position" ASC, i."createdAt" ASC LIMIT 1) AS "imageUrl"
      FROM ${PRODUCT_FROM}`;
    const fts = await this.prisma.$queryRaw<SearchSuggestions['products']>`
      ${select}
      WHERE ${PUBLIC_PRODUCT_SQL} AND p."searchVector" @@ ${tsQuery(search)}
      ORDER BY ts_rank(p."searchVector", ${tsQuery(search)}) DESC, p."soldCount" DESC, p."id" ASC
      LIMIT 6`;
    if (fts.length > 0) return fts;
    // typo tolerance: same transaction-local trigram thresholds as the search fallback (index-assisted <%)
    return this.prisma.$transaction(
      async (tx) => {
        await this.useTrigramThresholds(tx);
        return tx.$queryRaw<SearchSuggestions['products']>`
          ${select}
          WHERE ${PUBLIC_PRODUCT_SQL} AND ${search.text}::text <% p."title"
          ORDER BY word_similarity(${search.text}::text, p."title") DESC, p."soldCount" DESC, p."id" ASC
          LIMIT 6`;
      },
      { timeout: 10_000, maxWait: 5_000 },
    );
  }
}

/** Runs lazy query thunks concurrently (pool) or one after another (single transaction connection). */
async function runAll<T extends unknown[]>(parallel: boolean, ...fns: { [K in keyof T]: () => PromiseLike<T[K]> }): Promise<T> {
  if (parallel) return (await Promise.all(fns.map((f) => f()))) as T;
  const out: unknown[] = [];
  for (const f of fns) out.push(await f());
  return out as T;
}

function emptyResult(page: { page: number; pageSize: number }): SearchResult {
  return {
    ...paginated([], 0, page),
    facets: { categories: [], brands: [], colors: [], sizes: [], price: { minPaise: 0, maxPaise: 0 } },
    didYouMean: null,
  };
}
