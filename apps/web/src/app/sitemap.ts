import type { BrandSummary, Paginated } from '@rshub/shared';
import type { MetadataRoute } from 'next';
import { cacheLife, cacheTag } from 'next/cache';
import type { SitemapEntry } from '@/components/store/lib/types';
import { getPublic } from '@/lib/server-api';
import { siteUrl } from '@/lib/utils';

/** Static storefront pages that should be indexed. */
const STATIC_PAGES: {
  path: string;
  priority: number;
  changeFrequency: 'daily' | 'weekly' | 'monthly' | 'yearly';
}[] = [
  { path: '/', priority: 1, changeFrequency: 'daily' },
  { path: '/categories', priority: 0.8, changeFrequency: 'weekly' },
  { path: '/brands', priority: 0.6, changeFrequency: 'weekly' },
  { path: '/about', priority: 0.4, changeFrequency: 'monthly' },
  { path: '/contact', priority: 0.4, changeFrequency: 'monthly' },
  { path: '/help', priority: 0.5, changeFrequency: 'monthly' },
  { path: '/payments', priority: 0.3, changeFrequency: 'monthly' },
  { path: '/shipping-policy', priority: 0.3, changeFrequency: 'monthly' },
  { path: '/returns-policy', priority: 0.3, changeFrequency: 'monthly' },
  { path: '/cancellation-policy', priority: 0.3, changeFrequency: 'monthly' },
  { path: '/terms', priority: 0.2, changeFrequency: 'yearly' },
  { path: '/privacy', priority: 0.2, changeFrequency: 'yearly' },
  { path: '/grievance', priority: 0.2, changeFrequency: 'yearly' },
];

const PRODUCT_PAGE_SIZE = 5000;
/** A single sitemap file may hold 50,000 URLs; keep headroom for static, category and brand URLs. */
const MAX_PRODUCT_PAGES = 9;

async function safe<T>(p: Promise<T | null>): Promise<T | null> {
  try {
    return await p;
  } catch {
    return null;
  }
}

async function productEntries(): Promise<SitemapEntry[]> {
  const out: SitemapEntry[] = [];
  for (let page = 1; page <= MAX_PRODUCT_PAGES; page++) {
    const res = await safe(
      getPublic<Paginated<SitemapEntry>>(
        `/sitemap/products?page=${page}&pageSize=${PRODUCT_PAGE_SIZE}`,
        { tags: ['sitemap'], life: 'hours' },
      ),
    );
    if (!res?.items?.length) break;
    out.push(...res.items);
    if (page >= res.totalPages) break;
  }
  return out;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  'use cache';
  cacheLife('hours');
  cacheTag('sitemap');

  const [categories, brands, products] = await Promise.all([
    safe(
      getPublic<SitemapEntry[]>('/sitemap/categories', {
        tags: ['sitemap', 'categories'],
        life: 'hours',
      }),
    ),
    safe(getPublic<BrandSummary[]>('/brands', { tags: ['brands'], life: 'hours' })),
    productEntries(),
  ]);

  const date = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? undefined : d;
  };

  return [
    ...STATIC_PAGES.map((p) => ({
      url: siteUrl(p.path),
      changeFrequency: p.changeFrequency,
      priority: p.priority,
    })),
    ...(Array.isArray(categories) ? categories : []).map((c) => ({
      url: siteUrl(`/c/${encodeURIComponent(c.slug)}`),
      lastModified: date(c.updatedAt),
      changeFrequency: 'daily' as const,
      priority: 0.8,
    })),
    ...(Array.isArray(brands) ? brands : []).map((b) => ({
      url: siteUrl(`/brand/${encodeURIComponent(b.slug)}`),
      changeFrequency: 'weekly' as const,
      priority: 0.5,
    })),
    ...products.map((p) => ({
      url: siteUrl(`/p/${encodeURIComponent(p.slug)}`),
      lastModified: date(p.updatedAt),
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
  ];
}
