import { Skeleton } from '@/components/ui/skeleton';

export function ProductSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading product">
      <Skeleton className="mb-4 h-4 w-64" />
      <div className="grid gap-6 lg:grid-cols-2 lg:gap-10">
        <div className="flex flex-col-reverse gap-3 lg:flex-row">
          <div className="flex gap-2 lg:w-[72px] lg:flex-col">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="size-16 rounded-xl lg:size-[68px]" />
            ))}
          </div>
          <Skeleton className="aspect-square flex-1 rounded-2xl" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-16 w-full rounded-2xl" />
          <div className="flex gap-2">
            <Skeleton className="h-11 w-24 rounded-xl" />
            <Skeleton className="h-11 w-24 rounded-xl" />
            <Skeleton className="h-11 w-24 rounded-xl" />
          </div>
          <div className="flex gap-2.5">
            <Skeleton className="h-12 flex-1 rounded-xl" />
            <Skeleton className="h-12 flex-1 rounded-xl" />
          </div>
          <Skeleton className="h-32 w-full rounded-2xl" />
        </div>
      </div>
    </div>
  );
}
