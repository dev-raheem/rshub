import 'server-only';
import { fetchJson, type CacheLife } from './api-fetch';
import { buildSitemap } from './sitemap-build';

/**
 * Cloudflare Workers build (DEPLOY_TARGET=cloudflare): Cache Components are not yet supported by the
 * OpenNext adapter, so this variant uses the classic fetch cache (ISR: `next.revalidate` + tags).
 * Exports must match `cached.ts`.
 */
const SECONDS: Record<CacheLife, number> = { seconds: 30, minutes: 300, hours: 3600, days: 86_400 };

export async function cachedPublicJson<T>(path: string, life: CacheLife, tags: string[]): Promise<T | null> {
  return fetchJson<T>(path, { next: { revalidate: SECONDS[life], tags: ['api', ...tags] } });
}

export async function cachedCopyrightYear(): Promise<number> {
  return new Date().getFullYear();
}

export async function cachedSitemap() {
  return buildSitemap();
}
