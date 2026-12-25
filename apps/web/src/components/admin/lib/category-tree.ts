/**
 * Build a nested tree from the flat GET /admin/categories list (each row has parentId) and helpers
 * for the parent picker (a category cannot be moved under itself or its own descendants).
 */
export interface FlatCategory {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder?: number;
}

export type TreeNode<T extends FlatCategory> = T & { children: TreeNode<T>[]; level: number };

export function buildTree<T extends FlatCategory>(rows: readonly T[]): TreeNode<T>[] {
  const byId = new Map<string, TreeNode<T>>();
  for (const r of rows) byId.set(r.id, { ...r, children: [], level: 0 });
  const roots: TreeNode<T>[] = [];
  for (const node of byId.values()) {
    const parent = node.parentId ? byId.get(node.parentId) : undefined;
    if (parent && parent !== node) parent.children.push(node);
    else roots.push(node);
  }
  const order = (a: TreeNode<T>, b: TreeNode<T>) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name);
  const setLevels = (nodes: TreeNode<T>[], level: number, seen: Set<string>) => {
    nodes.sort(order);
    for (const n of nodes) {
      if (seen.has(n.id)) continue;
      seen.add(n.id);
      n.level = level;
      setLevels(n.children, level + 1, seen);
    }
  };
  setLevels(roots, 0, new Set());
  return roots;
}

/** Depth-first flattening (tree order) with levels — for indented <select> options. */
export function flattenTree<T extends FlatCategory>(nodes: readonly TreeNode<T>[]): TreeNode<T>[] {
  const out: TreeNode<T>[] = [];
  const visit = (list: readonly TreeNode<T>[]) => {
    for (const n of list) {
      out.push(n);
      visit(n.children);
    }
  };
  visit(nodes);
  return out;
}

/** Ids of a category and all its descendants. */
export function subtreeIds<T extends FlatCategory>(rows: readonly T[], id: string): Set<string> {
  const children = new Map<string, string[]>();
  for (const r of rows) {
    if (!r.parentId) continue;
    const list = children.get(r.parentId) ?? [];
    list.push(r.id);
    children.set(r.parentId, list);
  }
  const out = new Set<string>([id]);
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const c of children.get(cur) ?? []) {
      if (!out.has(c)) {
        out.add(c);
        stack.push(c);
      }
    }
  }
  return out;
}

/** Breadcrumb names root → self. */
export function categoryPathNames<T extends FlatCategory>(rows: readonly T[], id: string): string[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const names: string[] = [];
  let cur = byId.get(id);
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    names.unshift(cur.name);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return names;
}
