import { ProductCardSkeleton, Skeleton } from '@/components/ui/skeleton';

export function RailSkeleton({ title }: { title?: string }) {
  return (
    <section
      className="py-6"
      aria-busy="true"
      aria-label={title ? `Loading ${title}` : 'Loading products'}
    >
      <div className="mb-4">
        {title ? (
          <h2 className="text-xl font-extrabold text-navy-900 sm:text-2xl">{title}</h2>
        ) : (
          <Skeleton className="h-7 w-48" />
        )}
      </div>
      <div className="flex gap-3 overflow-hidden sm:gap-4">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="w-[46%] shrink-0 sm:w-[31%] md:w-[23%] lg:w-[18.5%]">
            <ProductCardSkeleton />
          </div>
        ))}
      </div>
    </section>
  );
}
