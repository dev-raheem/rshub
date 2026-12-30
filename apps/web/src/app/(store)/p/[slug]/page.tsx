import type { ProductCard, ProductDetail } from '@rshub/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { ProductRail } from '@/components/product/product-rail';
import { RailSkeleton } from '@/components/store/common/rail-skeleton';
import { RefreshButton } from '@/components/store/common/refresh-button';
import { RecentlyViewedRail } from '@/components/store/home/personal-rails';
import { jsonLdString, productJsonLd } from '@/components/store/lib/jsonld';
import { categoryHref, productHref } from '@/components/store/lib/routes';
import { load, loadPublicSettings } from '@/components/store/lib/server-data';
import { Description, SectionCard, Specifications } from '@/components/store/product/product-details';
import { ProductRecs } from '@/components/store/product/product-recs';
import { ProductSkeleton } from '@/components/store/product/product-skeleton';
import { ProductView } from '@/components/store/product/product-view';
import { Reviews } from '@/components/store/product/reviews';
import { Breadcrumbs } from '@/components/ui/breadcrumbs';
import { siteUrl } from '@/lib/utils';

const getProduct = (slug: string) => load<ProductDetail>(`/products/${encodeURIComponent(slug)}`, { tags: [`product:${slug}`] });

export async function generateMetadata({ params }: PageProps<'/p/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const r = await getProduct(slug);
  const p = r.data;
  // noindex only for a confirmed 404 — never because the API was briefly unreachable
  if (!p) return r.ok ? { title: 'Product not found', robots: { index: false } } : { title: 'Product' };
  const description = (p.metaDescription ?? p.description ?? '').replace(/\s+/g, ' ').trim().slice(0, 160) || `Buy ${p.title} online at the best price in India on RSHUB.`;
  const image = p.images[0]?.url ?? p.imageUrl;
  return {
    title: p.metaTitle ?? p.title,
    description,
    alternates: { canonical: productHref(p.slug) },
    openGraph: {
      type: 'website',
      title: p.metaTitle ?? p.title,
      description,
      url: productHref(p.slug),
      ...(image ? { images: [{ url: image, alt: p.title }] } : {}),
    },
  };
}

async function RelatedRail({ slug }: { slug: string }) {
  const r = await load<ProductCard[]>(`/products/${encodeURIComponent(slug)}/related?limit=12`, { tags: [`product:${slug}`] });
  const items = Array.isArray(r.data) ? r.data : [];
  return <ProductRail title="Related products" products={items} />;
}

async function ProductContent({ params }: Pick<PageProps<'/p/[slug]'>, 'params'>) {
  const { slug } = await params;
  const [r, settings] = await Promise.all([getProduct(slug), loadPublicSettings()]);
  if (r.ok && !r.data) notFound();
  if (!r.data) {
    return (
      <div role="alert" className="mt-6 flex flex-col items-center rounded-2xl border border-danger-50 bg-danger-50/40 px-6 py-16 text-center">
        <p className="text-lg font-bold text-navy-900">We couldn&apos;t load this product</p>
        <p className="mt-1 text-sm text-gray-600">Please check your connection and try again.</p>
        <div className="mt-4">
          <RefreshButton />
        </div>
      </div>
    );
  }
  const p = r.data;
  const crumbs = [
    { name: 'Home', href: '/' },
    ...p.category.breadcrumbs.map((b) => ({ name: b.name, href: categoryHref(b.slug) })),
    { name: p.title },
  ];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(productJsonLd(p, siteUrl(productHref(p.slug)))) }} />
      <div className="mb-4 overflow-hidden">
        <Breadcrumbs items={crumbs} />
      </div>
      <ProductView product={p} freeShippingThresholdPaise={settings?.freeShippingThresholdPaise ?? null} />

      <nav aria-label="Product sections" className="no-scrollbar mt-10 flex gap-2 overflow-x-auto">
        {[
          ['description', 'Description'],
          ['specifications', 'Specifications'],
          ['reviews', `Ratings & reviews${p.ratingCount ? ` (${p.ratingCount.toLocaleString('en-IN')})` : ''}`],
        ].map(([id, label]) => (
          <a key={id} href={`#${id}`} className="shrink-0 rounded-full border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-navy-800 hover:border-brand-600 hover:text-brand-700">
            {label}
          </a>
        ))}
      </nav>

      <div className="mt-4 space-y-5">
        <SectionCard id="description" title="Description">
          <Description text={p.description} />
        </SectionCard>
        <SectionCard id="specifications" title="Specifications">
          <Specifications product={p} />
        </SectionCard>
        <SectionCard id="reviews" title="Ratings & reviews">
          <Reviews productId={p.id} fallbackSummary={{ ratingAvg: p.ratingAvg, ratingCount: p.ratingCount, breakdown: p.ratingBreakdown }} />
        </SectionCard>
      </div>

      <div className="mt-6">
        <ProductRecs productId={p.id} kind="bought-together" title="Frequently bought together" />
        <ProductRecs productId={p.id} kind="similar" title="Similar products" subtitle="Alternatives in a similar price range" />
        <Suspense fallback={<RailSkeleton title="Related products" />}>
          <RelatedRail slug={p.slug} />
        </Suspense>
        <RecentlyViewedRail title="Recently viewed" excludeId={p.id} />
      </div>
    </>
  );
}

export default function ProductPage({ params }: PageProps<'/p/[slug]'>) {
  return (
    <main id="main" className="container-page pt-4 pb-28 sm:pt-6 sm:pb-10">
      <Suspense fallback={<ProductSkeleton />}>
        <ProductContent params={params} />
      </Suspense>
    </main>
  );
}
