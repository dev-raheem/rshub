'use client';

import type { ProductCard as ProductCardData } from '@rshub/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useRef, type ReactNode } from 'react';
import { ProductCard } from './product-card';

/** Horizontal, swipeable product row with arrow controls and an optional "View all" link. */
export function ProductRail({
  title,
  subtitle,
  products,
  viewAllHref,
  accessory,
}: {
  title: string;
  subtitle?: string | null;
  products: ProductCardData[];
  viewAllHref?: string | null;
  accessory?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const scroll = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.85, behavior: 'smooth' });
  if (products.length === 0) return null;
  return (
    <section aria-label={title} className="py-6">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-navy-900 sm:text-2xl">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-gray-500">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2">
          {accessory}
          {viewAllHref && (
            <Link href={viewAllHref} className="text-sm font-semibold text-brand-600 hover:underline">
              View all
            </Link>
          )}
          <div className="hidden gap-1 md:flex">
            <button type="button" onClick={() => scroll(-1)} aria-label="Scroll left" className="flex size-9 items-center justify-center rounded-full border border-gray-200 bg-white hover:border-brand-600">
              <ChevronLeft className="size-4" />
            </button>
            <button type="button" onClick={() => scroll(1)} aria-label="Scroll right" className="flex size-9 items-center justify-center rounded-full border border-gray-200 bg-white hover:border-brand-600">
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      </div>
      <div ref={ref} className="no-scrollbar -mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2 sm:gap-4">
        {products.map((p) => (
          <div key={p.id} className="w-[46%] shrink-0 snap-start sm:w-[31%] md:w-[23%] lg:w-[18.5%]">
            <ProductCard product={p} />
          </div>
        ))}
      </div>
    </section>
  );
}
