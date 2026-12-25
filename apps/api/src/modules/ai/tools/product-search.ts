import type { PrismaService } from '../../../common/prisma/prisma.service.js';

export interface RankedId {
  id: string;
  rank: number;
}

const MAX_CANDIDATES = 300;

/**
 * Full-text candidate search over Product.searchVector (maintained by the "search" trigger with the
 * 'simple' + 'english' configurations). Three passes, each only if the previous found nothing:
 *  1. all words must match (websearch syntax, either configuration);
 *  2. any word may match (ranked, so products matching more words come first);
 *  3. trigram word similarity on the title (typos such as "samsng").
 * Only coarse visibility filters are applied here; callers apply publicProductWhere + facets.
 */
export async function searchProductIds(prisma: PrismaService, query: string): Promise<RankedId[]> {
  const q = query.trim().slice(0, 200);
  if (!q) return [];

  const strict = await prisma.$queryRaw<RankedId[]>`
    SELECT p."id", (ts_rank(p."searchVector", qq.qe) + ts_rank(p."searchVector", qq.qs))::float8 AS "rank"
    FROM "Product" p,
         (SELECT websearch_to_tsquery('english', unaccent(${q})) AS qe,
                 websearch_to_tsquery('simple', unaccent(${q})) AS qs) qq
    WHERE p."status" = 'ACTIVE' AND p."deletedAt" IS NULL
      AND (p."searchVector" @@ qq.qe OR p."searchVector" @@ qq.qs)
    ORDER BY "rank" DESC
    LIMIT ${MAX_CANDIDATES}`;
  if (strict.length > 0) return strict;

  const loose = await prisma.$queryRaw<RankedId[]>`
    SELECT p."id", (COALESCE(ts_rank(p."searchVector", qq.qe), 0) + COALESCE(ts_rank(p."searchVector", qq.qs), 0))::float8 AS "rank"
    FROM "Product" p,
         (SELECT NULLIF(replace(plainto_tsquery('english', unaccent(${q}))::text, ' & ', ' | '), '')::tsquery AS qe,
                 NULLIF(replace(plainto_tsquery('simple', unaccent(${q}))::text, ' & ', ' | '), '')::tsquery AS qs) qq
    WHERE p."status" = 'ACTIVE' AND p."deletedAt" IS NULL
      AND (p."searchVector" @@ qq.qe OR p."searchVector" @@ qq.qs)
    ORDER BY "rank" DESC
    LIMIT ${MAX_CANDIDATES}`;
  if (loose.length > 0) return loose;

  return prisma.$queryRaw<RankedId[]>`
    SELECT p."id", word_similarity(${q}, p."title")::float8 AS "rank"
    FROM "Product" p
    WHERE p."status" = 'ACTIVE' AND p."deletedAt" IS NULL
      AND word_similarity(${q}, p."title") >= 0.45
    ORDER BY "rank" DESC
    LIMIT ${MAX_CANDIDATES}`;
}
