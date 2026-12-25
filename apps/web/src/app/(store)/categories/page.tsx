import type { CategoryNode } from '@rshub/shared';
import { ChevronRight, LayoutGrid } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LoadError } from '@/components/store/common/load-error';
import { categoryHref, ROUTES } from '@/components/store/lib/routes';
import { load } from '@/components/store/lib/server-data';
import { Breadcrumbs } from '@/components/ui/breadcrumbs';
import { EmptyState } from '@/components/ui/empty-state';
import { SmartImage } from '@/components/ui/smart-image';

export const metadata: Metadata = {
  title: 'All categories – Shop by category',
  description:
    'Explore every category on RSHUB: mobiles, electronics, fashion, home and kitchen, beauty, grocery and more, at the best prices in India.',
  alternates: { canonical: ROUTES.categories },
};

function countLabel(n: number | undefined) {
  return typeof n === 'number' ? `${n.toLocaleString('en-IN')} product${n === 1 ? '' : 's'}` : null;
}

function CategoryCard({ cat }: { cat: CategoryNode }) {
  const count = countLabel(cat.productCount);
  return (
    <section
      aria-labelledby={`cat-${cat.id}`}
      className="flex flex-col overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-card"
    >
      <Link href={categoryHref(cat.slug)} className="group flex items-center gap-4 p-4">
        <span className="relative size-16 shrink-0 overflow-hidden rounded-2xl bg-gradient-to-br from-brand-50 via-white to-accent-50 ring-1 ring-gray-100">
          {cat.imageUrl ? (
            <SmartImage
              src={cat.imageUrl}
              alt=""
              fill
              sizes="64px"
              className="object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <span className="flex size-full items-center justify-center font-display text-2xl font-extrabold text-brand-600">
              {cat.name.slice(0, 1)}
            </span>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <h2
            id={`cat-${cat.id}`}
            className="font-display text-lg font-extrabold text-navy-900 group-hover:text-brand-700"
          >
            {cat.name}
          </h2>
          {count && <span className="text-xs text-gray-500">{count}</span>}
        </span>
        <ChevronRight
          className="size-5 shrink-0 text-gray-300 transition group-hover:translate-x-0.5 group-hover:text-brand-600"
          aria-hidden
        />
      </Link>
      {cat.children.length > 0 && (
        <ul className="grid gap-x-4 border-t border-gray-100 px-4 py-3 sm:grid-cols-2">
          {cat.children.map((child) => (
            <li key={child.id} className="py-1">
              <Link
                href={categoryHref(child.slug)}
                className="text-sm font-semibold text-navy-800 hover:text-brand-700"
              >
                {child.name}
              </Link>
              {child.children.length > 0 && (
                <ul className="mt-1 space-y-0.5 pl-3">
                  {child.children.map((g) => (
                    <li key={g.id}>
                      <Link
                        href={categoryHref(g.slug)}
                        className="text-sm text-gray-600 hover:text-brand-700"
                      >
                        {g.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default async function CategoriesPage() {
  const r = await load<CategoryNode[]>('/categories', { tags: ['categories'], life: 'hours' });
  const tree = Array.isArray(r.data) ? r.data : [];

  return (
    <main id="main" className="container-page py-5 sm:py-8">
      <Breadcrumbs items={[{ name: 'Home', href: '/' }, { name: 'All categories' }]} />
      <h1 className="mt-2 font-display text-2xl font-extrabold text-navy-900 sm:text-3xl">
        All categories
      </h1>
      <p className="mt-1 text-sm text-gray-600">
        Everything you need, in one hub. Pick a category to start exploring.
      </p>
      <div className="mt-6">
        {!r.ok ? (
          <LoadError title="We couldn't load categories" />
        ) : tree.length === 0 ? (
          <EmptyState
            icon={<LayoutGrid />}
            title="Categories are coming soon"
            description="We are setting up the catalogue. Try searching for what you need."
            action={
              <Link
                href={ROUTES.search}
                className="inline-flex h-10 items-center rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700"
              >
                Search products
              </Link>
            }
            className="border border-gray-100 bg-white"
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {tree.map((c) => (
              <CategoryCard key={c.id} cat={c} />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
