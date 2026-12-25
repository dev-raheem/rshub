'use client';

import { Pagination } from '@/components/ui/pagination';
import { listingHref, updateParams, type ListingParams } from '../lib/listing-params';

/** Crawlable page links for a listing (real hrefs for SEO). */
export function ListingPagination({ basePath, params, totalPages }: { basePath: string; params: ListingParams; totalPages: number }) {
  return (
    <Pagination
      className="mt-8"
      page={Math.min(params.page, Math.max(totalPages, 1))}
      totalPages={totalPages}
      hrefFor={(p) => listingHref(basePath, updateParams(params, { page: p }))}
    />
  );
}
