'use client';

import type { SessionUser } from '@rshub/shared';
import { useQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { sk } from '../lib/keys';
import type { SellerAccount } from '../lib/types';

const noop = () => () => {};
/** false during SSR / first hydration pass, true afterwards. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}

/** Session (same cache entry as useSession) with its query status. */
export function useSessionQuery() {
  return useQuery({
    queryKey: qk.session,
    queryFn: () => api<{ user: SessionUser | null }>('/auth/session').then((r) => r.user),
    staleTime: 60_000,
  });
}

/** GET /seller/me — the caller's seller account in any status. */
export function useSellerAccount(enabled = true) {
  return useQuery({
    queryKey: sk.me,
    queryFn: () => api<SellerAccount>('/seller/me'),
    enabled,
    staleTime: 30_000,
  });
}
