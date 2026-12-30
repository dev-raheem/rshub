import type { CategoryDetail } from '@rshub/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { RefreshButton } from '@/components/store/common/refresh-button';
import { ListingSkeleton, ListingView } from '@/components/store/listing/listing-view';
import { loadListing } from '@/components/store/lib/listing-data';
import { hasFilters, parseListingParams } from '@/components/store/lib/listing-params';
import { categoryHref } from '@/components/store/lib/routes';
import { load } from '@/components/store/lib/server-data';
import { Breadcrumbs } from '@/components/ui/breadcrumbs';
import { SmartImage } from '@/components/ui/smart-image';

const getCategory = (slug: string) => load<CategoryDetail>(`/categories/${encodeURIComponent(slug)}`, { tags: ['categories', `category:${slug}`] });

export async function generateMetadata({ params, searchParams }: PageProps<'/c/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const [cat, sp] = await Promise.all([getCategory(slug), searchParams]);
  const c = cat.data;
  if (!c) return cat.ok ? { title: 'Category not found', robots: { index: false } } : { title: 'Shop by category' };
  const lp = parseListingParams(sp);
  const description = c.metaDescription ?? c.description ?? `Shop ${c.name} online at the best prices in India. Fast delivery, Cash on Delivery and easy returns on RSHUB.`;
  return {
    title: c.metaTitle ?? `${c.name} – Buy ${c.name} online at best prices`,
    description,
    alternates: { canonical: categoryHref(c.slug) },
    robots: hasFilters(lp) || lp.page > 1 || lp.q ? { index: false, follow: true } : undefined,
    openGraph: { title: c.metaTitle ?? c.name, description, url: categoryHref(c.slug), ...(c.imageUrl ? { images: [{ url: c.imageUrl }] } : {}) },
  };
}

async function CategoryContent({ params, searchParams }: PageProps<'/c/[slug]'>) {
  const { slug } = await params;
  const [cat, sp] = await Promise.all([getCategory(slug), searchParams]);
  if (cat.ok && !cat.data) notFound();
  if (!cat.data) {
    return (
      <div role="alert" className="flex flex-col items-center rounded-2xl border border-danger-50 bg-danger-50/40 px-6 py-14 text-center">
        <p className="text-lg font-bold text-navy-900">We couldn&apos;t load this category</p>
        <p className="mt-1 text-sm text-gray-600">Please try again in a moment.</p>
        <div className="mt-4">
          <RefreshButton />
        </div>
      </div>
    );
  }
  const c = cat.data;
  const lp = parseListingParams(sp);
  const listing = await loadListing('/products', lp, { category: c.slug }, [`category:${c.slug}`]);
  const crumbs = [{ name: 'Home', href: '/' }, ...c.breadcrumbs.map((b) => ({ name: b.name, href: categoryHref(b.slug) }))];

  return (
    <>
      <header className="mb-6">
        <Breadcrumbs items={crumbs} />
        <div className="mt-3 flex items-start gap-4">
          {c.imageUrl && (
            <span className="relative hidden size-16 shrink-0 overflow-hidden rounded-2xl bg-gray-50 sm:block">
              <SmartImage src={c.imageUrl} alt="" fill sizes="64px" className="object-cover" />
            </span>
          )}
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-extrabold text-navy-900 sm:text-3xl">{c.name}</h1>
            {c.description && <p className="mt-1 max-w-3xl text-sm text-gray-600">{c.description}</p>}
          </div>
        </div>
        {c.children.length > 0 && (
          <nav aria-label={`${c.name} subcategories`} className="mt-4">
            <ul className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              {c.children.map((ch) => (
                <li key={ch.id} className="shrink-0">
                  <Link
                    href={categoryHref(ch.slug)}
                    className="flex h-10 items-center gap-2 rounded-full border border-gray-200 bg-white pr-4 pl-1.5 text-sm font-semibold text-navy-800 transition-colors hover:border-brand-600 hover:text-brand-700"
                  >
                    <span className="relative size-7 overflow-hidden rounded-full bg-gradient-to-br from-brand-50 to-accent-50">
                      {ch.imageUrl ? (
                        <SmartImage src={ch.imageUrl} alt="" fill sizes="28px" className="object-cover" />
                      ) : (
                        <span className="flex size-full items-center justify-center text-xs font-extrabold text-brand-600">{ch.name.slice(0, 1)}</span>
                      )}
                    </span>
                    {ch.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </header>
      <ListingView
        basePath={categoryHref(c.slug)}
        params={lp}
        load={listing}
        hide={{ category: true }}
        emptyTitle={`No ${c.name} products yet`}
        emptyHint="Sellers are adding new products to this category. Explore other categories in the meantime."
      />
    </>
  );
}

export default function CategoryPage(props: PageProps<'/c/[slug]'>) {
  return (
    <main id="main" className="container-page py-5 sm:py-8">
      <Suspense fallback={<ListingSkeleton />}>
        <CategoryContent {...props} />
      </Suspense>
    </main>
  );
}
