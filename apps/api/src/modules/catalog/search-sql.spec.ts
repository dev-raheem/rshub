import { filterConditions, orderClause, PUBLIC_PRODUCT_SQL, textCondition, whereClause } from './search-sql.js';
import { parseSearch } from './search-text.js';

describe('search-sql', () => {
  it('mirrors publicProductWhere with bound parameters', () => {
    expect(PUBLIC_PRODUCT_SQL.values).toEqual(['ACTIVE', 'APPROVED']);
    expect(PUBLIC_PRODUCT_SQL.sql).toContain('p."deletedAt" IS NULL');
  });

  it('binds every user value as a parameter (no string concatenation)', () => {
    const evil = "x'; DROP TABLE \"Product\"; --";
    const f = filterConditions({
      categoryPath: evil,
      brandSlugs: [evil],
      colors: [evil],
      sizes: [evil],
      sellerSlug: evil,
      minPrice: 100,
      maxPrice: 200,
      rating: 4,
      discount: 10,
      inStock: true,
    });
    const search = parseSearch(evil)!;
    const where = whereClause(textCondition('fts', search), f);
    expect(where.sql).not.toContain('DROP TABLE');
    expect(where.values).toEqual(expect.arrayContaining([evil, `${evil}/%`, [evil], 100, 200, 4, 10]));
  });

  it('excludes the requested filter keys (disjunctive facets)', () => {
    const f = filterConditions({ brandSlugs: ['acme'], colors: ['black'], sizes: [], minPrice: 5 });
    const all = whereClause(null, f);
    const noBrand = whereClause(null, f, ['brand']);
    expect(all.values).toContain(5);
    expect(all.values).toEqual(expect.arrayContaining([['acme'], ['black']]));
    expect(noBrand.values).not.toEqual(expect.arrayContaining([['acme']]));
    expect(noBrand.values).toEqual(expect.arrayContaining([['black']]));
  });

  it('omits empty filters', () => {
    const f = filterConditions({ brandSlugs: [], colors: [], sizes: [], inStock: false, rating: 0, discount: 0 });
    expect(Object.keys(f)).toEqual([]);
  });

  it('uses ts_rank for relevance with FTS and similarity for the trigram fallback', () => {
    const s = parseSearch('iph')!;
    expect(orderClause('relevance', 'fts', s).sql).toContain('ts_rank');
    expect(orderClause('relevance', 'trgm', s).sql).toContain('similarity');
    expect(orderClause('relevance', 'none', null).sql).toContain('soldCount');
    expect(orderClause('price_asc', 'fts', s).sql).toContain('"minPricePaise" ASC');
    for (const sort of ['popular', 'price_asc', 'price_desc', 'newest', 'rating', 'discount', 'relevance'] as const) {
      expect(orderClause(sort, 'none', null).sql).toMatch(/p\."id" ASC$/);
    }
  });

  it('trigram condition uses the GIN-indexable operators', () => {
    const sql = textCondition('trgm', parseSearch('iphnoe'))!;
    expect(sql.sql).toContain('p."title" %');
    expect(sql.sql).toContain('<% p."title"');
    expect(textCondition('none', parseSearch('x'))).toBeNull();
  });
});
