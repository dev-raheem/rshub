import type { HomeSection } from '@rshub/shared';
import Link from 'next/link';
import { SmartImage } from '@/components/ui/smart-image';
import { categoryHref } from '../lib/routes';

type Cat = NonNullable<HomeSection['categories']>[number];

/** Circular category tiles (home "Featured categories" and the /categories quick links). */
export function CategoryTiles({ title, subtitle, categories, viewAllHref }: { title: string; subtitle?: string | null; categories: Cat[]; viewAllHref?: string | null }) {
  if (categories.length === 0) return null;
  return (
    <section aria-label={title}>
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-navy-900 sm:text-2xl">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-gray-500">{subtitle}</p>}
        </div>
        {viewAllHref && (
          <Link href={viewAllHref} className="text-sm font-semibold text-brand-600 hover:underline">
            View all
          </Link>
        )}
      </div>
      <ul className="no-scrollbar -mx-1 flex gap-3 overflow-x-auto px-1 pb-1 sm:grid sm:grid-cols-[repeat(auto-fill,minmax(110px,1fr))] sm:gap-4 sm:overflow-visible">
        {categories.map((c) => (
          <li key={c.id} className="w-[84px] shrink-0 sm:w-auto">
            <Link href={categoryHref(c.slug)} className="group flex flex-col items-center gap-2 rounded-2xl p-1 text-center">
              <span className="relative aspect-square w-full overflow-hidden rounded-full bg-gradient-to-br from-brand-50 via-white to-accent-50 ring-1 ring-gray-100 transition-all duration-200 group-hover:-translate-y-0.5 group-hover:shadow-card-hover group-hover:ring-brand-200">
                {c.imageUrl ? (
                  <SmartImage src={c.imageUrl} alt="" fill sizes="(max-width: 640px) 84px, 140px" className="object-cover transition-transform duration-300 group-hover:scale-105" />
                ) : (
                  <span className="flex size-full items-center justify-center font-display text-2xl font-extrabold text-brand-600">{c.name.slice(0, 1)}</span>
                )}
              </span>
              <span className="line-clamp-2 text-xs font-semibold text-navy-800 group-hover:text-brand-700 sm:text-sm">{c.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
