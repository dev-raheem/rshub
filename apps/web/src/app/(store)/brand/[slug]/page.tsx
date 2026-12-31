import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { LoadError } from '@/components/store/common/load-error';
import { ListingSkeleton, ListingView } from '@/components/store/listing/listing-view';
import { loadListing } from '@/components/store/lib/listing-data';
import { hasFilters, parseListingParams } from '@/components/store/lib/listing-params';
import { brandHref, ROUTES } from '@/components/store/lib/routes';
import { load } from '@/components/store/lib/server-data';
import type { BrandDetail } from '@/components/store/lib/types';
import { Breadcrumbs } from '@/components/ui/breadcrumbs';
import { SmartImage } from '@/components/ui/smart-image';

const getBrand = (slug: string) =>
  load<BrandDetail>(`/brands/${encodeURIComponent(slug)}`, { tags: ['brands', `brand:${slug}`] });

export async function generateMetadata({
  params,
  searchParams,
}: PageProps<'/brand/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const [r, sp] = await Promise.all([getBrand(slug), searchParams]);
  const b = r.data;
  if (!b) return r.ok ? { title: 'Brand not found', robots: { index: false } } : { title: 'Brand' };
  const lp = parseListingParams(sp);
  const description = (
    b.description ?? `Shop genuine ${b.name} products online at the best prices in India on RSHUB.`
  ).slice(0, 160);
  return {
    title: `${b.name} – Shop ${b.name} products online`,
    description,
    alternates: { canonical: brandHref(b.slug) },
    robots: hasFilters(lp) || lp.page > 1 || lp.q ? { index: false, follow: true } : undefined,
    openGraph: {
      title: b.name,
      description,
      url: brandHref(b.slug),
      ...(b.logoUrl ? { images: [{ url: b.logoUrl }] } : {}),
    },
  };
}

async function BrandContent({ params, searchParams }: PageProps<'/brand/[slug]'>) {
  const { slug } = await params;
  const [r, sp] = await Promise.all([getBrand(slug), searchParams]);
  if (r.ok && !r.data) notFound();
  if (!r.data) return <LoadError title="We couldn't load this brand" />;
  const b = r.data;
  const lp = parseListingParams(sp);
  const listing = await loadListing('/products', lp, { brand: b.slug }, [`brand:${b.slug}`]);

  return (
    <>
      <Breadcrumbs
        items={[
          { name: 'Home', href: '/' },
          { name: 'Brands', href: ROUTES.brands },
          { name: b.name },
        ]}
      />
      <header className="relative mt-3 mb-6 overflow-hidden rounded-3xl border border-gray-100 bg-gradient-to-br from-white via-brand-50/50 to-accent-50/40 p-5 sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <span className="relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-card sm:size-24">
            {b.logoUrl ? (
              <SmartImage
                src={b.logoUrl}
                alt={`${b.name} logo`}
                fill
                sizes="96px"
                className="object-contain p-2"
                priority
              />
            ) : (
              <span className="font-display text-3xl font-extrabold text-brand-600">
                {b.name.slice(0, 1)}
              </span>
            )}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-wide text-brand-700 uppercase">
              {b.isFeatured ? 'Featured brand' : 'Brand'}
            </p>
            <h1 className="mt-0.5 font-display text-2xl font-extrabold text-navy-900 sm:text-3xl">
              {b.name}
            </h1>
            {b.description && (
              <p className="mt-1.5 max-w-3xl text-sm text-gray-600">{b.description}</p>
            )}
            <p className="mt-2 text-sm font-semibold text-navy-800">
              {b.productCount.toLocaleString('en-IN')} product{b.productCount === 1 ? '' : 's'}
            </p>
          </div>
        </div>
      </header>
      <ListingView
        basePath={brandHref(b.slug)}
        params={lp}
        load={listing}
        hide={{ brand: true }}
        emptyTitle={`No ${b.name} products right now`}
        emptyHint="Products from this brand are out of stock or being listed. Explore other brands in the meantime."
      />
    </>
  );
}

export default function BrandPage(props: PageProps<'/brand/[slug]'>) {
  return (
    <main id="main" className="container-page py-5 sm:py-8">
      <Suspense fallback={<ListingSkeleton />}>
        <BrandContent {...props} />
      </Suspense>
    </main>
  );
}
