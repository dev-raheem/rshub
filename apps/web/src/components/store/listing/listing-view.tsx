import type { SearchFacets } from '@rshub/shared';
import { SearchX } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ProductGrid } from '@/components/product/product-grid';
import { EmptyState } from '@/components/ui/empty-state';
import { ProductGridSkeleton, Skeleton } from '@/components/ui/skeleton';
import { RefreshButton } from '../common/refresh-button';
import type { ListingLoad } from '../lib/listing-data';
import { clearFilters, hasFilters, listingHref, PAGE_SIZE, resultRange, type ListingParams } from '../lib/listing-params';
import { ROUTES, searchHref } from '../lib/routes';
import { FilterPanel } from './filter-panel';
import { PendingResults, ListingNavProvider } from './listing-nav';
import { ListingPagination } from './listing-pagination';
import { ActiveFilterChips, MobileListingBar, SortSelect } from './listing-toolbar';

const EMPTY_FACETS: SearchFacets = { categories: [], brands: [], colors: [], sizes: [], price: { minPaise: 0, maxPaise: 0 } };

/**
 * The product listing used by search, category, brand and store pages: desktop filter sidebar,
 * mobile filter/sort sheets, active chips, result count, sort, grid, did-you-mean, empty and error
 * states and crawlable pagination. The URL (`params`) is the single source of truth.
 */
export function ListingView({
  basePath,
  params,
  load,
  hide,
  emptyTitle,
  emptyHint,
}: {
  basePath: string;
  params: ListingParams;
  load: ListingLoad;
  hide?: { category?: boolean; brand?: boolean };
  emptyTitle?: string;
  emptyHint?: ReactNode;
}) {
  const result = load.result;
  const facets = result?.facets ?? EMPTY_FACETS;
  const total = result?.total ?? 0;
  const pageSize = result?.pageSize ?? PAGE_SIZE;
  const { from, to } = resultRange(params.page, pageSize, total);
  const filtered = hasFilters(params);

  return (
    <ListingNavProvider>
      <div className="lg:grid lg:grid-cols-[256px_minmax(0,1fr)] lg:gap-8">
        <aside className="hidden lg:block" aria-label="Filters">
          <div className="sticky top-36 max-h-[calc(100vh-10rem)] overflow-y-auto rounded-2xl border border-gray-100 bg-white px-4 py-1">
            <FilterPanel basePath={basePath} params={params} facets={facets} hide={hide} />
          </div>
        </aside>

        <div className="min-w-0">
          <MobileListingBar basePath={basePath} params={params} facets={facets} total={total} hide={hide} />
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 lg:mt-0">
            <p className="text-sm text-gray-500" aria-live="polite">
              {load.ok && total > 0 ? (
                <>
                  Showing <span className="font-semibold text-navy-900">{from.toLocaleString('en-IN')}–{to.toLocaleString('en-IN')}</span> of{' '}
                  <span className="font-semibold text-navy-900">{total.toLocaleString('en-IN')}</span> result{total === 1 ? '' : 's'}
                  {params.q && (
                    <>
                      {' '}
                      for <span className="font-semibold text-navy-900">“{params.q}”</span>
                    </>
                  )}
                </>
              ) : load.ok ? (
                'No results'
              ) : null}
            </p>
            <SortSelect basePath={basePath} params={params} />
          </div>
          <div className="mt-3">
            <ActiveFilterChips basePath={basePath} params={params} facets={facets} />
          </div>
          {result?.didYouMean && result.didYouMean.toLowerCase() !== params.q.toLowerCase() && (
            <p className="mt-3 rounded-xl bg-accent-50 px-4 py-2.5 text-sm text-navy-800">
              Did you mean{' '}
              <Link href={searchHref(result.didYouMean)} className="font-semibold text-brand-700 underline-offset-2 hover:underline">
                {result.didYouMean}
              </Link>
              ?
            </p>
          )}

          <PendingResults className="mt-5">
            {!load.ok ? (
              <div role="alert" className="flex flex-col items-center rounded-2xl border border-danger-50 bg-danger-50/40 px-6 py-12 text-center">
                <p className="text-base font-bold text-navy-900">We couldn&apos;t load products</p>
                <p className="mt-1 text-sm text-gray-600">Something went wrong on our side. Please try again.</p>
                <div className="mt-4">
                  <RefreshButton />
                </div>
              </div>
            ) : result && result.items.length > 0 ? (
              <>
                <ProductGrid products={result.items} priorityCount={params.page === 1 ? 4 : 0} className="lg:grid-cols-3 xl:grid-cols-4" />
                <ListingPagination basePath={basePath} params={params} totalPages={result.totalPages} />
              </>
            ) : (
              <EmptyState
                icon={<SearchX />}
                title={emptyTitle ?? (params.q ? `No results for “${params.q}”` : 'No products found')}
                description={
                  filtered ? (
                    'Try removing some filters or widening the price range.'
                  ) : (
                    emptyHint ?? (params.q ? 'Check the spelling, try a more general word, or browse our categories.' : 'New products are added every day. Please check back soon.')
                  )
                }
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    {filtered && (
                      <Link href={listingHref(basePath, clearFilters(params))} className="inline-flex h-10 items-center rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700">
                        Clear all filters
                      </Link>
                    )}
                    <Link href={ROUTES.categories} className="inline-flex h-10 items-center rounded-xl border border-gray-300 px-4 text-sm font-semibold text-navy-900 hover:border-brand-600">
                      Browse categories
                    </Link>
                  </div>
                }
                className="rounded-2xl border border-gray-100 bg-white"
              />
            )}
          </PendingResults>
        </div>
      </div>
    </ListingNavProvider>
  );
}

/** Suspense fallback for listing pages. */
export function ListingSkeleton({ withHeader = true }: { withHeader?: boolean }) {
  return (
    <div aria-busy="true" aria-label="Loading products">
      {withHeader && (
        <div className="mb-6">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="mt-3 h-8 w-64" />
        </div>
      )}
      <div className="lg:grid lg:grid-cols-[256px_minmax(0,1fr)] lg:gap-8">
        <div className="hidden space-y-4 rounded-2xl border border-gray-100 p-4 lg:block">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i}>
              <Skeleton className="h-4 w-24" />
              <Skeleton className="mt-3 h-3 w-full" />
              <Skeleton className="mt-2 h-3 w-4/5" />
            </div>
          ))}
        </div>
        <div>
          <Skeleton className="mb-5 h-10 w-full lg:w-72" />
          <ProductGridSkeleton count={8} />
        </div>
      </div>
    </div>
  );
}
