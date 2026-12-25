'use client';

import type { ProductCard } from '@rshub/shared';
import { ProductRail } from '@/components/product/product-rail';
import { ErrorState } from '@/components/ui/empty-state';
import { RailSkeleton } from './rail-skeleton';

/** A ProductRail fed by a react-query result: skeleton while loading, retry on error, hidden when empty. */
export function QueryRail({
  title,
  subtitle,
  viewAllHref,
  products,
  isLoading,
  isError,
  onRetry,
}: {
  title: string;
  subtitle?: string | null;
  viewAllHref?: string | null;
  products: ProductCard[] | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  if (isLoading) return <RailSkeleton title={title} />;
  if (isError)
    return (
      <section className="py-6" aria-label={title}>
        <h2 className="mb-4 text-xl font-extrabold text-navy-900 sm:text-2xl">{title}</h2>
        <ErrorState
          title={`Couldn't load ${title.toLowerCase()}`}
          description="Please check your connection and try again."
          onRetry={onRetry}
        />
      </section>
    );
  if (!products?.length) return null;
  return (
    <ProductRail title={title} subtitle={subtitle} products={products} viewAllHref={viewAllHref} />
  );
}
