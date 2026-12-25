'use client';

import type { ProductCard } from '@rshub/shared';
import { useQuery } from '@tanstack/react-query';
import { useSession } from '@/hooks/use-session';
import { api } from '@/lib/api';
import { QueryRail } from '../common/query-rail';
import { asList, safeInternalHref } from '../lib/format';
import { recentlyViewed } from '../lib/local-lists';
import { useMounted } from '../lib/use-mounted';
import { RailSkeleton } from '../common/rail-skeleton';

/** RECOMMENDED: GET /recommendations/for-you (personalised when signed in, popular otherwise). */
export function RecommendedRail({ title, subtitle, viewAllUrl }: { title: string; subtitle?: string | null; viewAllUrl?: string | null }) {
  const mounted = useMounted();
  const { user, isLoading: sessionLoading } = useSession();
  const q = useQuery({
    queryKey: ['recommendations', 'for-you', user?.id ?? 'guest'],
    enabled: !sessionLoading,
    queryFn: () => api<unknown>('/recommendations/for-you', { query: { limit: 12 } }).then((r) => asList<ProductCard>(r)),
    staleTime: 5 * 60_000,
  });
  if (!mounted) return <RailSkeleton title={title} />;
  return (
    <QueryRail
      title={title}
      subtitle={subtitle}
      viewAllHref={safeInternalHref(viewAllUrl)}
      products={q.data}
      isLoading={sessionLoading || q.isLoading}
      isError={q.isError}
      onRetry={() => void q.refetch()}
    />
  );
}

/** RECENTLY_VIEWED: signed-in users from GET /me/recently-viewed, guests from ids stored on this device. */
export function RecentlyViewedRail({ title, subtitle, excludeId }: { title: string; subtitle?: string | null; excludeId?: string }) {
  const mounted = useMounted();
  const { user, isLoading: sessionLoading } = useSession();
  // guests: ids saved on this device (read after hydration so server and client markup match)
  const guestIds = mounted ? recentlyViewed.get() : null;
  const ids = (guestIds ?? []).filter((id) => id !== excludeId).slice(0, 20);
  const q = useQuery({
    queryKey: user ? ['recently-viewed', user.id] : ['recently-viewed', 'guest', ids.join(',')],
    enabled: !sessionLoading && (!!user || (guestIds !== null && ids.length > 0)),
    queryFn: () =>
      user
        ? api<unknown>('/me/recently-viewed').then((r) => asList<ProductCard>(r))
        : api<ProductCard[]>('/products/by-ids', { query: { ids: ids.join(',') } }).then((r) => asList<ProductCard>(r)),
    staleTime: 60_000,
  });
  const products = q.data?.filter((p) => p.id !== excludeId);
  if (!mounted) return null;
  return (
    <QueryRail
      title={title}
      subtitle={subtitle}
      products={products}
      isLoading={sessionLoading || (q.isLoading && q.fetchStatus !== 'idle')}
      isError={q.isError}
      onRetry={() => void q.refetch()}
    />
  );
}
