/**
 * List state lives in the URL (page, filters, sort) so admin views are shareable and survive reloads.
 * Pure helpers — the React hook is hooks/use-url-state.ts.
 */
export type QueryValue = string | number | boolean | null | undefined;

/**
 * Apply `updates` to a query string. null/undefined/'' remove a key. Changing any key other than
 * `page` resets pagination (unless `resetPage: false`). `page=1` is dropped to keep URLs canonical.
 */
export function mergeSearch(current: string | URLSearchParams, updates: Record<string, QueryValue>, opts: { resetPage?: boolean } = {}): string {
  const sp = new URLSearchParams(typeof current === 'string' ? current.replace(/^\?/, '') : current.toString());
  for (const [key, value] of Object.entries(updates)) {
    if (value === null || value === undefined || value === '') sp.delete(key);
    else sp.set(key, String(value));
  }
  const touchesOtherThanPage = Object.keys(updates).some((k) => k !== 'page');
  if (opts.resetPage ?? touchesOtherThanPage) {
    if (!('page' in updates)) sp.delete('page');
  }
  if (sp.get('page') === '1') sp.delete('page');
  sp.sort();
  return sp.toString();
}

/** Positive integer param with bounds; falls back on missing/invalid input. */
export function intParam(value: string | null | undefined, fallback: number, min = 1, max = 1_000_000): number {
  if (value == null || value.trim() === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** Value only when it is one of `allowed`. */
export function enumParam<T extends string>(value: string | null | undefined, allowed: readonly T[]): T | undefined {
  return value != null && (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
}

/** YYYY-MM-DD only. */
export function dateParam(value: string | null | undefined): string | undefined {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ? value : undefined;
}

/** Trimmed, length-capped text param (undefined when empty). */
export function textParam(value: string | null | undefined, max = 120): string | undefined {
  const t = value?.trim();
  return t ? t.slice(0, max) : undefined;
}

/** Count of active filters among `keys` (for "Filters (2)" badges / clear-all). */
export function activeFilterCount(sp: URLSearchParams, keys: readonly string[]): number {
  return keys.filter((k) => (sp.get(k) ?? '') !== '').length;
}
