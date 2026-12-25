import type { Paginated } from '@rshub/shared';

/**
 * Tolerant list helpers. Several admin endpoints are still being implemented concurrently and the
 * plan does not say whether some return a bare array or a Paginated envelope — accept both.
 */
export type ListResponse<T> = T[] | Paginated<T> | { items: T[]; total?: number } | null | undefined;

export function asItems<T>(data: ListResponse<T>): T[] {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  return Array.isArray(data.items) ? data.items : [];
}

export function asPaginated<T>(data: ListResponse<T>, page = 1, pageSize = 20): Paginated<T> {
  if (!data) return { items: [], page, pageSize, total: 0, totalPages: 1 };
  if (Array.isArray(data)) return { items: data, page: 1, pageSize: data.length || pageSize, total: data.length, totalPages: 1 };
  const items = Array.isArray(data.items) ? data.items : [];
  const p = data as Partial<Paginated<T>>;
  const total = typeof p.total === 'number' ? p.total : items.length;
  const size = typeof p.pageSize === 'number' && p.pageSize > 0 ? p.pageSize : pageSize;
  return {
    items,
    page: typeof p.page === 'number' ? p.page : page,
    pageSize: size,
    total,
    totalPages: typeof p.totalPages === 'number' ? p.totalPages : Math.max(1, Math.ceil(total / size)),
  };
}

/** Sort a copy of rows by a key accessor (client-side sorting for non-paginated lists). */
export function sortRows<T>(rows: readonly T[], accessor: (row: T) => string | number | null | undefined, dir: 'asc' | 'desc'): T[] {
  const mul = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = accessor(a);
    const y = accessor(b);
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    if (typeof x === 'number' && typeof y === 'number') return (x - y) * mul;
    return String(x).localeCompare(String(y), 'en-IN', { numeric: true, sensitivity: 'base' }) * mul;
  });
}

/** Move an item from one index to another (returns a new array). */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return [...list];
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}
