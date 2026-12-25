import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ListingSkeleton, ListingView } from '@/components/store/listing/listing-view';
import { loadListing } from '@/components/store/lib/listing-data';
import { parseListingParams } from '@/components/store/lib/listing-params';
import { Breadcrumbs } from '@/components/ui/breadcrumbs';

export async function generateMetadata({ searchParams }: PageProps<'/search'>): Promise<Metadata> {
  const p = parseListingParams(await searchParams);
  return {
    title: p.q ? `${p.q} – Search results` : 'Search products',
    description: p.q ? `Shop ${p.q} online at the best prices in India on RSHUB.` : 'Search mobiles, electronics, fashion, home and more on RSHUB.',
    alternates: { canonical: '/search' },
    robots: { index: false, follow: true },
  };
}

async function SearchContent({ searchParams }: Pick<PageProps<'/search'>, 'searchParams'>) {
  const params = parseListingParams(await searchParams);
  const load = await loadListing('/products', params);
  return (
    <>
      <div className="mb-5">
        <Breadcrumbs items={[{ name: 'Home', href: '/' }, { name: params.q ? `Search: ${params.q}` : 'All products' }]} />
        <h1 className="mt-2 font-display text-2xl font-extrabold text-navy-900 sm:text-3xl">
          {params.q ? (
            <>
              Results for <span className="text-brand-700">“{params.q}”</span>
            </>
          ) : (
            'All products'
          )}
        </h1>
      </div>
      <ListingView basePath="/search" params={params} load={load} />
    </>
  );
}

export default function SearchPage({ searchParams }: PageProps<'/search'>) {
  return (
    <main id="main" className="container-page py-5 sm:py-8">
      <Suspense fallback={<ListingSkeleton />}>
        <SearchContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
