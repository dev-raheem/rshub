/**
 * Field-level diff of two JSON snapshots (audit log before/after). Plain objects are walked
 * recursively; arrays and primitives are compared as whole values.
 */
export type DiffKind = 'added' | 'removed' | 'changed' | 'unchanged';

export interface DiffEntry {
  /** dotted path, e.g. "pickupAddress.city"; "" for a root primitive */
  path: string;
  kind: DiffKind;
  before?: unknown;
  after?: unknown;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

export function diffJson(before: unknown, after: unknown, opts: { includeUnchanged?: boolean } = {}): DiffEntry[] {
  const out: DiffEntry[] = [];
  const walk = (b: unknown, a: unknown, path: string) => {
    if (isPlainObject(b) && isPlainObject(a)) {
      const keys = Array.from(new Set([...Object.keys(b), ...Object.keys(a)])).sort();
      for (const k of keys) walk(b[k], a[k], path ? `${path}.${k}` : k);
      return;
    }
    if (b === undefined && a === undefined) return;
    if (isPlainObject(a) && (b === undefined || b === null)) {
      for (const k of Object.keys(a).sort()) walk(undefined, a[k], path ? `${path}.${k}` : k);
      return;
    }
    if (isPlainObject(b) && (a === undefined || a === null)) {
      for (const k of Object.keys(b).sort()) walk(b[k], undefined, path ? `${path}.${k}` : k);
      return;
    }
    if (b === undefined) out.push({ path, kind: 'added', after: a });
    else if (a === undefined) out.push({ path, kind: 'removed', before: b });
    else if (same(a, b)) {
      if (opts.includeUnchanged) out.push({ path, kind: 'unchanged', before: b, after: a });
    } else out.push({ path, kind: 'changed', before: b, after: a });
  };
  walk(before ?? undefined, after ?? undefined, '');
  return out;
}

/** Compact single-line rendering of a JSON value for diff cells. */
export function previewValue(v: unknown, max = 120): string {
  if (v === undefined) return '—';
  if (v === null) return 'null';
  if (typeof v === 'string') return v.length > max ? `${v.slice(0, max)}…` : v;
  let s: string;
  try {
    s = JSON.stringify(v);
  } catch {
    s = String(v);
  }
  return s.length > max ? `${s.slice(0, max)}…` : s;
}
