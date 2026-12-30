import 'server-only';
import { fetchJsonWith } from './api-fetch-core';

/** Low-level server-side JSON fetch against the RSHUB API (shared by both cache implementations). */
export { API_URL, ServerApiError, type CacheLife } from './api-fetch-core';

export async function fetchJson<T>(path: string, init?: RequestInit): Promise<T | null> {
  return fetchJsonWith<T>((url, i) => fetch(url, i), path, init);
}
