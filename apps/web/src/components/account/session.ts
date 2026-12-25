'use client';

import type { SessionUser } from '@rshub/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';

/**
 * Same cache entry as `useSession()` (qk.session, same fetcher) but exposes the query status, so
 * guards can tell "still checking" from "definitely signed out" without redirecting too early.
 */
export function useSessionState() {
  const q = useQuery({
    queryKey: qk.session,
    queryFn: () => api<{ user: SessionUser | null }>('/auth/session').then((r) => r.user),
    staleTime: 60_000,
  });
  return {
    user: q.data ?? null,
    status: q.status,
    resolved: q.status === 'success',
    error: q.error,
    refetch: q.refetch,
  };
}
