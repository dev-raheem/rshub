import 'server-only';
import type { CategoryNode } from '@rshub/shared';
import { getPublic } from '@/lib/server-api';
import type { PublicSettings } from './types';

/**
 * Server-side reads for the storefront shell and pages. Catalog/CMS reads are cached through
 * getPublic(); these wrappers turn API failures into `{ ok: false }` so a page can render a
 * branded error state instead of crashing the whole layout.
 */
export type Loaded<T> = { ok: true; data: T | null } | { ok: false; data: null };

export async function load<T>(path: string, opts: Parameters<typeof getPublic>[1] = {}): Promise<Loaded<T>> {
  try {
    return { ok: true, data: await getPublic<T>(path, opts) };
  } catch {
    return { ok: false, data: null };
  }
}

export async function loadCategoryTree(): Promise<CategoryNode[]> {
  const r = await load<CategoryNode[]>('/categories', { tags: ['categories'], life: 'hours' });
  return Array.isArray(r.data) ? r.data : [];
}

export async function loadPublicSettings(): Promise<PublicSettings | null> {
  const r = await load<PublicSettings>('/settings/public', { tags: ['settings'], life: 'hours' });
  return r.data;
}
