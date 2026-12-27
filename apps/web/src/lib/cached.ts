import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { fetchJson, type CacheLife } from './api-fetch';
import { buildSitemap } from './sitemap-build';

/**
 * All Cache Components ('use cache') usage lives in this module so deployment targets that do not
 * support Cache Components yet (Cloudflare Workers via OpenNext) can swap in `cached.cloudflare.ts`
 * at build time (see next.config.ts). Keep both files' exports identical.
 */

export async function cachedPublicJson<T>(path: string, life: CacheLife, tags: string[]): Promise<T | null> {
  'use cache';
  if (life === 'seconds') cacheLife('seconds');
  else if (life === 'hours') cacheLife('hours');
  else if (life === 'days') cacheLife('days');
  else cacheLife('minutes');
  cacheTag('api', ...tags);
  return fetchJson<T>(path);
}

export async function cachedCopyrightYear(): Promise<number> {
  'use cache';
  cacheLife('days');
  return new Date().getFullYear();
}

export async function cachedSitemap() {
  'use cache';
  cacheLife('hours');
  cacheTag('sitemap');
  return buildSitemap();
}
