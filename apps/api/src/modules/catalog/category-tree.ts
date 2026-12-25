import type { CategoryNode } from '@rshub/shared';

/** Maximum nesting: depth 0 (root) … MAX_CATEGORY_DEPTH - 1. */
export const MAX_CATEGORY_DEPTH = 5;

export interface CategoryRow {
  id: string;
  name: string;
  slug: string;
  imageUrl: string | null;
  parentId: string | null;
  path: string;
  depth: number;
  sortOrder: number;
  isActive: boolean;
}

const byOrder = (a: CategoryRow, b: CategoryRow) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);

function childrenIndex<T extends CategoryRow>(rows: T[]): Map<string | null, T[]> {
  const ids = new Set(rows.map((r) => r.id));
  const map = new Map<string | null, T[]>();
  for (const r of rows) {
    // orphans (parent missing) are treated as roots so they never disappear silently
    const key = r.parentId && ids.has(r.parentId) ? r.parentId : null;
    const list = map.get(key) ?? [];
    list.push(r);
    map.set(key, list);
  }
  for (const list of map.values()) list.sort(byOrder);
  return map;
}

/**
 * Totals per category = direct count + all descendants (inactive descendants included, matching the
 * search category filter which uses the materialised path).
 */
export function subtreeTotals(rows: CategoryRow[], directCounts: Map<string, number>): Map<string, number> {
  const children = childrenIndex(rows);
  const totals = new Map<string, number>();
  const visit = (row: CategoryRow, seen: Set<string>): number => {
    if (seen.has(row.id)) return 0; // defensive: corrupt cycle
    seen.add(row.id);
    let sum = directCounts.get(row.id) ?? 0;
    for (const c of children.get(row.id) ?? []) sum += visit(c, seen);
    totals.set(row.id, sum);
    return sum;
  };
  const seen = new Set<string>();
  for (const root of children.get(null) ?? []) visit(root, seen);
  return totals;
}

/**
 * Public category tree: only active categories whose ancestors are all active, ordered by
 * sortOrder then name, with productCount = public products in the category and its descendants.
 */
export function buildCategoryTree(rows: CategoryRow[], directCounts: Map<string, number>): CategoryNode[] {
  const children = childrenIndex(rows);
  const totals = subtreeTotals(rows, directCounts);
  const build = (row: CategoryRow, seen: Set<string>): CategoryNode => {
    seen.add(row.id);
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      imageUrl: row.imageUrl,
      parentId: row.parentId,
      productCount: totals.get(row.id) ?? 0,
      children: (children.get(row.id) ?? []).filter((c) => c.isActive && !seen.has(c.id)).map((c) => build(c, seen)),
    };
  };
  const seen = new Set<string>();
  return (children.get(null) ?? []).filter((r) => r.isActive).map((r) => build(r, seen));
}

/** Depth-first (tree order) flattening for admin lists. */
export function flattenTreeOrder<T extends CategoryRow>(rows: T[]): T[] {
  const children = childrenIndex(rows);
  const out: T[] = [];
  const seen = new Set<string>();
  const walk = (list: T[]) => {
    for (const r of list) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      out.push(r);
      walk(children.get(r.id) ?? []);
    }
  };
  walk(children.get(null) ?? []);
  return out;
}

/** True when `path` is `ancestorPath` itself or lies underneath it. */
export function isSelfOrDescendantPath(path: string, ancestorPath: string): boolean {
  return path === ancestorPath || path.startsWith(`${ancestorPath}/`);
}

export function pathIds(path: string): string[] {
  return path.split('/').filter(Boolean);
}

export function childPath(parentPath: string | null | undefined, id: string): string {
  return parentPath ? `${parentPath}/${id}` : id;
}

/** Root→self breadcrumbs (inclusive) from a materialised path. Unknown ids are skipped. */
export function breadcrumbsFromPath(path: string, byId: Map<string, { name: string; slug: string }>): { name: string; slug: string }[] {
  return pathIds(path)
    .map((id) => byId.get(id))
    .filter((c): c is { name: string; slug: string } => !!c)
    .map((c) => ({ name: c.name, slug: c.slug }));
}

export type ReparentCheck =
  | { ok: true; newPath: string; newDepth: number; depthDelta: number }
  | { ok: false; reason: string };

/**
 * Validates moving category `cat` (with deepest descendant at `maxSubtreeDepth`) under `parent`
 * (null = make it a root) and computes its new path/depth.
 */
export function planReparent(
  cat: { id: string; path: string; depth: number },
  parent: { id: string; path: string; depth: number } | null,
  maxSubtreeDepth: number,
): ReparentCheck {
  if (parent) {
    if (parent.id === cat.id) return { ok: false, reason: 'A category cannot be its own parent.' };
    if (isSelfOrDescendantPath(parent.path, cat.path)) {
      return { ok: false, reason: 'A category cannot be moved under one of its own sub-categories.' };
    }
  }
  const newDepth = parent ? parent.depth + 1 : 0;
  const depthDelta = newDepth - cat.depth;
  if (maxSubtreeDepth + depthDelta > MAX_CATEGORY_DEPTH - 1) {
    return { ok: false, reason: `Categories can be nested at most ${MAX_CATEGORY_DEPTH} levels deep.` };
  }
  return { ok: true, newPath: childPath(parent?.path, cat.id), newDepth, depthDelta };
}
