import type { BrandSummary } from '@rshub/shared';
import Link from 'next/link';
import { SmartImage } from '@/components/ui/smart-image';
import { brandHref } from '../lib/routes';

/** Brand logo strip linking to /brand/[slug]. */
export function BrandStrip({ title, subtitle, brands, viewAllHref }: { title: string; subtitle?: string | null; brands: BrandSummary[]; viewAllHref?: string | null }) {
  if (brands.length === 0) return null;
  return (
    <section aria-label={title}>
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-navy-900 sm:text-2xl">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-gray-500">{subtitle}</p>}
        </div>
        <Link href={viewAllHref ?? '/brands'} className="text-sm font-semibold text-brand-600 hover:underline">
          All brands
        </Link>
      </div>
      <ul className="no-scrollbar -mx-1 flex gap-3 overflow-x-auto px-1 pb-1 sm:gap-4">
        {brands.map((b) => (
          <li key={b.id} className="w-32 shrink-0 sm:w-40">
            <Link
              href={brandHref(b.slug)}
              className="group flex h-24 flex-col items-center justify-center gap-1.5 rounded-2xl border border-gray-100 bg-white p-3 transition-all hover:-translate-y-0.5 hover:border-gray-200 hover:shadow-card-hover"
            >
              {b.logoUrl ? (
                <span className="relative h-10 w-full">
                  <SmartImage src={b.logoUrl} alt={b.name} fill sizes="160px" className="object-contain" />
                </span>
              ) : (
                <span className="font-display text-lg font-extrabold text-navy-900">{b.name}</span>
              )}
              {b.logoUrl && <span className="truncate text-xs font-medium text-gray-500 group-hover:text-brand-700">{b.name}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
