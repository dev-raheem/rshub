import 'server-only';
import type { SearchResult } from '@rshub/shared';
import { getPublic, getPublicFresh } from '@/lib/server-api';
import { hasFilters, toApiQueryString, type FixedFilters, type ListingParams } from './listing-params';

export type ListingLoad = { ok: true; result: SearchResult | null } | { ok: false; result: null };

/**
 * Fetch a listing page. Unfiltered browse pages (no query, no filters) are cached and shared by all
 * visitors; free-text searches and filtered views are fetched fresh per request.
 */
export async function loadListing(endpoint: string, p: ListingParams, fixed: FixedFilters = {}, tags: string[] = []): Promise<ListingLoad> {
  const path = `${endpoint}?${toApiQueryString(p, fixed)}`;
  try {
    const cacheable = !p.q && !hasFilters(p);
    const result = cacheable ? await getPublic<SearchResult>(path, { tags: ['listing', ...tags] }) : await getPublicFresh<SearchResult>(path);
    return { ok: true, result };
  } catch {
    return { ok: false, result: null };
  }
}
