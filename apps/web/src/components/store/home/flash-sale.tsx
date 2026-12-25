'use client';

import type { HomeSection } from '@rshub/shared';
import { ChevronRight, Zap } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { ProductCard } from '@/components/product/product-card';
import { safeInternalHref } from '../lib/format';
import { Countdown } from './countdown';

/** Flash sale: accent banner with a live countdown and a product rail. Hides itself when the sale ends. */
export function FlashSale({ section }: { section: HomeSection }) {
  const [ended, setEnded] = useState(false);
  const onDone = useCallback(() => setEnded(true), []);
  const products = section.products ?? [];
  if (ended || products.length === 0) return null;
  const viewAll = safeInternalHref(section.viewAllUrl);
  return (
    <section aria-label={section.title} className="overflow-hidden rounded-3xl bg-gradient-to-br from-accent-500 via-accent-600 to-[#d1460a] p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-2xl bg-white/15">
            <Zap className="size-6 fill-white text-white" aria-hidden />
          </span>
          <div>
            <h2 className="font-display text-xl font-extrabold text-white sm:text-2xl">{section.title}</h2>
            {section.subtitle && <p className="text-sm text-white/85">{section.subtitle}</p>}
          </div>
        </div>
        <div className="flex items-center gap-3">
          {section.endsAt && <Countdown endsAt={section.endsAt} onDone={onDone} />}
          {viewAll && (
            <Link href={viewAll} className="hidden items-center gap-1 rounded-xl bg-white px-3.5 py-2 text-sm font-semibold text-accent-700 hover:bg-accent-50 sm:flex">
              View all <ChevronRight className="size-4" aria-hidden />
            </Link>
          )}
        </div>
      </div>
      <div className="no-scrollbar -mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-1 sm:gap-4">
        {products.map((p) => (
          <div key={p.id} className="w-[46%] shrink-0 snap-start sm:w-[31%] md:w-[23%] lg:w-[18.5%]">
            <ProductCard product={p} />
          </div>
        ))}
      </div>
    </section>
  );
}
