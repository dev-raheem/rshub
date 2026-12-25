'use client';

import type { OrderDetail } from '@rshub/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';

export function useOrder(id: string, opts: { pollWhile?: (order: OrderDetail) => boolean; intervalMs?: number } = {}) {
  const { pollWhile, intervalMs = 4000 } = opts;
  return useQuery({
    queryKey: qk.order(id),
    queryFn: () => api<OrderDetail>(`/orders/${encodeURIComponent(id)}`),
    enabled: !!id,
    refetchInterval: pollWhile ? (q) => (q.state.data && pollWhile(q.state.data) && q.state.dataUpdateCount < 30 ? intervalMs : false) : false,
  });
}
