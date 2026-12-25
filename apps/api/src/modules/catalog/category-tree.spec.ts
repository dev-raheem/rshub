import {
  breadcrumbsFromPath,
  buildCategoryTree,
  type CategoryRow,
  flattenTreeOrder,
  isSelfOrDescendantPath,
  planReparent,
  subtreeTotals,
} from './category-tree.js';

const row = (id: string, parentId: string | null, path: string, extra: Partial<CategoryRow> = {}): CategoryRow => ({
  id,
  name: id.toUpperCase(),
  slug: id,
  imageUrl: null,
  parentId,
  path,
  depth: path.split('/').length - 1,
  sortOrder: 0,
  isActive: true,
  ...extra,
});

const rows = [
  row('fashion', null, 'fashion', { sortOrder: 2 }),
  row('shoes', 'fashion', 'fashion/shoes', { sortOrder: 1 }),
  row('bags', 'fashion', 'fashion/bags', { sortOrder: 0 }),
  row('sneakers', 'shoes', 'fashion/shoes/sneakers'),
  row('hidden', 'fashion', 'fashion/hidden', { isActive: false }),
  row('hiddenchild', 'hidden', 'fashion/hidden/hiddenchild'),
  row('mobiles', null, 'mobiles', { sortOrder: 1 }),
];

describe('category-tree', () => {
  it('sums product counts over descendants (inactive included)', () => {
    const totals = subtreeTotals(rows, new Map([['sneakers', 3], ['shoes', 1], ['hiddenchild', 2], ['mobiles', 5]]));
    expect(totals.get('shoes')).toBe(4);
    expect(totals.get('fashion')).toBe(6);
    expect(totals.get('mobiles')).toBe(5);
    expect(totals.get('bags')).toBe(0);
  });

  it('builds an ordered public tree without inactive subtrees', () => {
    const tree = buildCategoryTree(rows, new Map([['sneakers', 3]]));
    expect(tree.map((n) => n.slug)).toEqual(['mobiles', 'fashion']);
    const fashion = tree[1]!;
    expect(fashion.children.map((c) => c.slug)).toEqual(['bags', 'shoes']);
    expect(fashion.productCount).toBe(3);
    expect(fashion.children[1]!.children[0]).toMatchObject({ slug: 'sneakers', productCount: 3, parentId: 'shoes', children: [] });
    expect(JSON.stringify(tree)).not.toContain('hidden');
  });

  it('flattens in depth-first tree order', () => {
    expect(flattenTreeOrder(rows).map((r) => r.id)).toEqual([
      'mobiles', 'fashion', 'bags', 'hidden', 'hiddenchild', 'shoes', 'sneakers',
    ]);
  });

  it('detects descendants by path', () => {
    expect(isSelfOrDescendantPath('fashion/shoes', 'fashion')).toBe(true);
    expect(isSelfOrDescendantPath('fashion', 'fashion')).toBe(true);
    expect(isSelfOrDescendantPath('fashionista', 'fashion')).toBe(false);
  });

  it('builds breadcrumbs root→self', () => {
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(breadcrumbsFromPath('fashion/shoes/sneakers', byId)).toEqual([
      { name: 'FASHION', slug: 'fashion' },
      { name: 'SHOES', slug: 'shoes' },
      { name: 'SNEAKERS', slug: 'sneakers' },
    ]);
  });

  it('plans re-parenting and forbids cycles / excessive depth', () => {
    const shoes = { id: 'shoes', path: 'fashion/shoes', depth: 1 };
    expect(planReparent(shoes, { id: 'mobiles', path: 'mobiles', depth: 0 }, 2)).toEqual({
      ok: true, newPath: 'mobiles/shoes', newDepth: 1, depthDelta: 0,
    });
    expect(planReparent(shoes, null, 2)).toEqual({ ok: true, newPath: 'shoes', newDepth: 0, depthDelta: -1 });
    expect(planReparent(shoes, { id: 'sneakers', path: 'fashion/shoes/sneakers', depth: 2 }, 2).ok).toBe(false);
    expect(planReparent(shoes, { id: 'shoes', path: 'fashion/shoes', depth: 1 }, 2).ok).toBe(false);
    expect(planReparent(shoes, { id: 'deep', path: 'a/b/c/deep', depth: 3 }, 2).ok).toBe(false);
  });
});
