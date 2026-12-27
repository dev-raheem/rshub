import type { MetadataRoute } from 'next';
import { cachedSitemap } from '@/lib/cached';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return cachedSitemap();
}
