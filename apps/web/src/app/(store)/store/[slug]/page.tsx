import type { SellerPublicProfile } from '@rshub/shared';
import { BadgeCheck, CalendarDays, MapPin, Package, Star } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { LoadError } from '@/components/store/common/load-error';
import { ListingSkeleton, ListingView } from '@/components/store/listing/listing-view';
import { sinceLabel } from '@/components/store/lib/format';
import { loadListing } from '@/components/store/lib/listing-data';
import { hasFilters, parseListingParams } from '@/components/store/lib/listing-params';
import { storeHref } from '@/components/store/lib/routes';
import { load } from '@/components/store/lib/server-data';
import { Breadcrumbs } from '@/components/ui/breadcrumbs';
import { SmartImage } from '@/components/ui/smart-image';

const getStore = (slug: string) =>
  load<SellerPublicProfile>(`/stores/${encodeURIComponent(slug)}`, {
    tags: ['stores', `store:${slug}`],
  });

export async function generateMetadata({
  params,
  searchParams,
}: PageProps<'/store/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const [r, sp] = await Promise.all([getStore(slug), searchParams]);
  const s = r.data;
  if (!s) return r.ok ? { title: 'Store not found', robots: { index: false } } : { title: 'Store' };
  const lp = parseListingParams(sp);
  const description = (
    s.description ??
    `Shop ${s.storeName} on RSHUB: genuine products, fast delivery and easy returns.`
  )
    .replace(/\s+/g, ' ')
    .slice(0, 160);
  return {
    title: `${s.storeName} – Official store on RSHUB`,
    description,
    alternates: { canonical: storeHref(s.slug) },
    robots: hasFilters(lp) || lp.page > 1 || lp.q ? { index: false, follow: true } : undefined,
    openGraph: {
      title: s.storeName,
      description,
      url: storeHref(s.slug),
      ...(s.bannerUrl || s.logoUrl ? { images: [{ url: (s.bannerUrl ?? s.logoUrl)! }] } : {}),
    },
  };
}

async function StoreContent({ params, searchParams }: PageProps<'/store/[slug]'>) {
  const { slug } = await params;
  const [r, sp] = await Promise.all([getStore(slug), searchParams]);
  if (r.ok && !r.data) notFound();
  if (!r.data) return <LoadError title="We couldn't load this store" />;
  const s = r.data;
  const lp = parseListingParams(sp);
  const listing = await loadListing(`/stores/${encodeURIComponent(s.slug)}/products`, lp, {}, [
    `store:${s.slug}`,
  ]);
  const since = sinceLabel(s.joinedAt);

  return (
    <>
      <Breadcrumbs items={[{ name: 'Home', href: '/' }, { name: s.storeName }]} />
      <header className="mt-3 mb-6 overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-card">
        <div className="relative h-28 bg-gradient-to-br from-navy-900 via-brand-800 to-brand-600 sm:h-44">
          {s.bannerUrl && (
            <SmartImage
              src={s.bannerUrl}
              alt=""
              fill
              sizes="(min-width: 1320px) 1320px, 100vw"
              className="object-cover"
              priority
            />
          )}
          <div
            className="absolute inset-0 bg-gradient-to-t from-navy-900/50 to-transparent"
            aria-hidden
          />
        </div>
        <div className="flex flex-col gap-4 px-5 pb-5 sm:flex-row sm:items-end sm:px-8 sm:pb-7">
          <span className="relative -mt-10 flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-4 border-white bg-white shadow-card sm:-mt-12 sm:size-24">
            {s.logoUrl ? (
              <SmartImage
                src={s.logoUrl}
                alt={`${s.storeName} logo`}
                fill
                sizes="96px"
                className="object-contain p-1"
              />
            ) : (
              <span className="font-display text-3xl font-extrabold text-brand-600">
                {s.storeName.slice(0, 1)}
              </span>
            )}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold text-navy-900 sm:text-3xl">
              {s.storeName}
              <BadgeCheck className="size-6 shrink-0 text-brand-600" aria-label="Verified seller" />
            </h1>
            <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-gray-600">
              {s.ratingAvg !== null && s.ratingAvg > 0 && (
                <li className="flex items-center gap-1.5">
                  <Star className="size-4 fill-success-500 text-success-500" aria-hidden />
                  <span className="font-semibold text-navy-900">{s.ratingAvg.toFixed(1)}</span>{' '}
                  seller rating
                </li>
              )}
              <li className="flex items-center gap-1.5">
                <Package className="size-4 text-gray-400" aria-hidden />
                {s.productCount.toLocaleString('en-IN')} product{s.productCount === 1 ? '' : 's'}
              </li>
              {s.location && (
                <li className="flex items-center gap-1.5">
                  <MapPin className="size-4 text-gray-400" aria-hidden />
                  {s.location}
                </li>
              )}
              {since && (
                <li className="flex items-center gap-1.5">
                  <CalendarDays className="size-4 text-gray-400" aria-hidden />
                  Selling on RSHUB since {since}
                </li>
              )}
            </ul>
          </div>
        </div>
        {s.description && (
          <p className="border-t border-gray-100 px-5 py-4 text-sm leading-relaxed text-gray-600 sm:px-8">
            {s.description}
          </p>
        )}
      </header>
      <h2 className="mb-4 font-display text-xl font-extrabold text-navy-900">
        Products from {s.storeName}
      </h2>
      <ListingView
        basePath={storeHref(s.slug)}
        params={lp}
        load={listing}
        emptyTitle="This store has no products listed right now"
        emptyHint="The seller is updating their catalogue. Please check back soon."
      />
    </>
  );
}

export default function StorePage(props: PageProps<'/store/[slug]'>) {
  return (
    <main id="main" className="container-page py-5 sm:py-8">
      <Suspense fallback={<ListingSkeleton />}>
        <StoreContent {...props} />
      </Suspense>
    </main>
  );
}
