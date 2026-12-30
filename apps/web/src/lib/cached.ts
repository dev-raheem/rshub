import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { fetchJson, type CacheLife } from './api-fetch';
import { buildSitemap } from './sitemap-build';

/** All Cache Components ('use cache') usage for public API data lives in this module. */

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
