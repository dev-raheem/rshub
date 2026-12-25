import { ProductGridSkeleton, Skeleton } from '@/components/ui/skeleton';

/** Route-level skeleton for storefront pages while their server content streams in. */
export default function StoreLoading() {
  return (
    <main id="main" className="container-page py-5 sm:py-8" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="mt-3 h-8 w-72 max-w-full" />
      <Skeleton className="mt-6 h-40 w-full rounded-2xl sm:h-56" />
      <div className="mt-8">
        <ProductGridSkeleton count={8} />
      </div>
    </main>
  );
}
