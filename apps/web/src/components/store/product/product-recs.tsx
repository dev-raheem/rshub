'use client';

import type { ProductCard } from '@rshub/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { QueryRail } from '../common/query-rail';
import { asList } from '../lib/format';
import { useMounted } from '../lib/use-mounted';
import { RailSkeleton } from '../common/rail-skeleton';

/** Recommendation rail for a product (GET /recommendations/{similar|bought-together}/:productId). */
export function ProductRecs({ productId, kind, title, subtitle }: { productId: string; kind: 'similar' | 'bought-together'; title: string; subtitle?: string }) {
  const mounted = useMounted();
  const q = useQuery({
    queryKey: ['recommendations', kind, productId],
    queryFn: () => api<unknown>(`/recommendations/${kind}/${encodeURIComponent(productId)}`, { query: { limit: 12 } }).then((r) => asList<ProductCard>(r)),
    staleTime: 10 * 60_000,
  });
  if (!mounted) return <RailSkeleton title={title} />;
  return (
    <QueryRail
      title={title}
      subtitle={subtitle}
      products={q.data?.filter((p) => p.id !== productId)}
      isLoading={q.isLoading}
      isError={q.isError}
      onRetry={() => void q.refetch()}
    />
  );
}
