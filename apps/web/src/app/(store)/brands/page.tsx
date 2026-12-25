import type { BrandSummary } from '@rshub/shared';
import { Award } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LoadError } from '@/components/store/common/load-error';
import { brandHref, ROUTES } from '@/components/store/lib/routes';
import { load } from '@/components/store/lib/server-data';
import { Breadcrumbs } from '@/components/ui/breadcrumbs';
import { EmptyState } from '@/components/ui/empty-state';
import { SmartImage } from '@/components/ui/smart-image';
import { groupByInitial } from '@/components/store/lib/group';

export const metadata: Metadata = {
  title: 'All brands – Shop top brands online',
  description:
    'Browse every brand on RSHUB, from electronics and fashion to beauty, home and grocery. Genuine products, fast delivery and easy returns.',
  alternates: { canonical: ROUTES.brands },
};

function BrandTile({ brand, featured }: { brand: BrandSummary; featured?: boolean }) {
  return (
    <Link
      href={brandHref(brand.slug)}
      className="group flex flex-col items-center gap-3 rounded-2xl border border-gray-100 bg-white p-4 text-center transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-card-hover"
    >
      <span
        className={`relative flex aspect-[2/1] w-full items-center justify-center overflow-hidden rounded-xl ${featured ? 'bg-gradient-to-br from-gray-50 to-brand-50/60' : 'bg-gray-50'}`}
      >
        {brand.logoUrl ? (
          <SmartImage
            src={brand.logoUrl}
            alt=""
            fill
            sizes="(min-width: 1024px) 180px, 45vw"
            className="object-contain p-2 transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <span className="font-display text-2xl font-extrabold text-brand-600">
            {brand.name.slice(0, 1)}
          </span>
        )}
      </span>
      <span className="line-clamp-2 text-sm font-semibold text-navy-900 group-hover:text-brand-700">
        {brand.name}
      </span>
    </Link>
  );
}

export default async function BrandsPage() {
  const [all, featured] = await Promise.all([
    load<BrandSummary[]>('/brands', { tags: ['brands'], life: 'hours' }),
    load<BrandSummary[]>('/brands?featured=true', { tags: ['brands'], life: 'hours' }),
  ]);
  const brands = Array.isArray(all.data) ? all.data : [];
  const top = Array.isArray(featured.data) ? featured.data : [];
  const groups = groupByInitial(brands, (b) => b.name);
  /** A–Z jump navigation only pays off for a long brand list. */
  const showIndex = brands.length > 24;

  return (
    <main id="main" className="container-page py-5 sm:py-8">
      <Breadcrumbs items={[{ name: 'Home', href: '/' }, { name: 'Brands' }]} />
      <h1 className="mt-2 font-display text-2xl font-extrabold text-navy-900 sm:text-3xl">
        All brands
      </h1>
      <p className="mt-1 text-sm text-gray-600">
        Genuine products from brands you love, sold by verified sellers.
      </p>

      {!all.ok ? (
        <div className="mt-6">
          <LoadError title="We couldn't load brands" />
        </div>
      ) : brands.length === 0 ? (
        <EmptyState
          icon={<Award />}
          title="No brands yet"
          description="Brands appear here as sellers list their products."
          action={
            <Link
              href={ROUTES.categories}
              className="inline-flex h-10 items-center rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Browse categories
            </Link>
          }
          className="mt-6 border border-gray-100 bg-white"
        />
      ) : (
        <>
          {top.length > 0 && (
            <section aria-labelledby="featured-brands" className="mt-6">
              <h2
                id="featured-brands"
                className="font-display text-xl font-extrabold text-navy-900"
              >
                Featured brands
              </h2>
              <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {top.map((b) => (
                  <li key={b.id}>
                    <BrandTile brand={b} featured />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {showIndex ? (
            <>
              <nav
                aria-label="Jump to letter"
                className="no-scrollbar mt-8 flex gap-1 overflow-x-auto rounded-xl border border-gray-100 bg-white p-1.5"
              >
                {groups.map((g) => (
                  <a
                    key={g.key}
                    href={`#brands-${g.key === '#' ? 'num' : g.key}`}
                    className="flex size-9 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-navy-800 hover:bg-brand-50 hover:text-brand-700"
                  >
                    {g.key}
                  </a>
                ))}
              </nav>

              <div className="mt-6 space-y-8">
                {groups.map((g) => (
                  <section
                    key={g.key}
                    id={`brands-${g.key === '#' ? 'num' : g.key}`}
                    aria-labelledby={`brands-h-${g.key === '#' ? 'num' : g.key}`}
                    className="scroll-mt-40"
                  >
                    <h2
                      id={`brands-h-${g.key === '#' ? 'num' : g.key}`}
                      className="border-b border-gray-100 pb-2 font-display text-lg font-extrabold text-navy-900"
                    >
                      {g.key}
                    </h2>
                    <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
                      {g.items.map((b) => (
                        <li key={b.id}>
                          <BrandTile brand={b} />
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </>
          ) : (
            <section aria-labelledby="all-brands" className="mt-8">
              <h2 id="all-brands" className="font-display text-xl font-extrabold text-navy-900">
                All brands A–Z
              </h2>
              <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {groups
                  .flatMap((g) => g.items)
                  .map((b) => (
                    <li key={b.id}>
                      <BrandTile brand={b} />
                    </li>
                  ))}
              </ul>
            </section>
          )}
        </>
      )}
    </main>
  );
}
