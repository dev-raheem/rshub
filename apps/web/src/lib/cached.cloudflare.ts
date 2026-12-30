import 'server-only';
import { fetchJson, type CacheLife } from './api-fetch';
import { buildSitemap } from './sitemap-build';

/**
 * Cloudflare Workers build (DEPLOY_TARGET=cloudflare). Cache Components are not supported by the
 * OpenNext adapter, and on the Free plan the incremental cache is read-only static assets, so anything
 * cached would stay frozen at its build-time value until the next deploy. Public data is therefore
 * fetched on every request (the API caches it in Redis), which keeps prices and stock live.
 * Exports must match `cached.ts`.
 */
export async function cachedPublicJson<T>(path: string, _life: CacheLife, _tags: string[]): Promise<T | null> {
  return fetchJson<T>(path, { cache: 'no-store' });
}

export async function cachedCopyrightYear(): Promise<number> {
  return new Date().getFullYear();
}

export async function cachedSitemap() {
  return buildSitemap();
}
