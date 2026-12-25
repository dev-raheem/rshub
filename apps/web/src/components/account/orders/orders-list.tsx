'use client';

import type { OrderStatus, OrderSummary, Paginated } from '@rshub/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Package } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { Pagination } from '@/components/ui/pagination';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { cn } from '@/lib/utils';
import { friendlyError } from '../errors';
import { PageHeader } from '../kit/page-header';
import { OrderCard, OrderCardSkeleton } from './order-card';

export const ORDER_TABS: { value: '' | OrderStatus; label: string }[] = [
  { value: '', label: 'All orders' },
  { value: 'PENDING_PAYMENT', label: 'Awaiting payment' },
  { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'SHIPPED', label: 'Shipped' },
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'RETURN_REQUESTED', label: 'Returns' },
];

const PAGE_SIZE = 10;

export function OrdersList() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const rawStatus = params.get('status') ?? '';
  const status = ORDER_TABS.some((t) => t.value === rawStatus) ? (rawStatus as '' | OrderStatus) : '';
  const page = Math.max(1, Number(params.get('page')) || 1);

  const q = useQuery({
    queryKey: qk.orders({ status, page, pageSize: PAGE_SIZE }),
    queryFn: () => api<Paginated<OrderSummary>>('/orders', { query: { status: status || undefined, page, pageSize: PAGE_SIZE } }),
    placeholderData: keepPreviousData,
  });

  const go = (next: { status?: string; page?: number }) => {
    const sp = new URLSearchParams();
    const s = next.status ?? status;
    const p = next.page ?? 1;
    if (s) sp.set('status', s);
    if (p > 1) sp.set('page', String(p));
    const qs = sp.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  return (
    <div>
      <PageHeader title="My orders" description="Track deliveries, download invoices, return items or buy again." />
      <div role="tablist" aria-label="Filter orders by status" className="no-scrollbar -mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-1">
        {ORDER_TABS.map((t) => {
          const active = t.value === status;
          return (
            <button
              key={t.value || 'all'}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => go({ status: t.value, page: 1 })}
              className={cn(
                'h-9 shrink-0 rounded-full border px-4 text-sm font-semibold whitespace-nowrap transition-colors',
                active ? 'border-navy-900 bg-navy-900 text-white' : 'border-gray-200 bg-white text-navy-800 hover:border-gray-300',
              )}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {q.isPending ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <OrderCardSkeleton key={i} />
          ))}
        </div>
      ) : q.isError ? (
        <ErrorState title="We couldn’t load your orders" description={friendlyError(q.error)} onRetry={() => void q.refetch()} />
      ) : q.data.items.length === 0 ? (
        <div className="rounded-2xl border border-gray-200/80 bg-white shadow-card">
          <EmptyState
            icon={<Package />}
            title={status ? 'No orders here' : 'No orders yet'}
            description={status ? 'You don’t have any orders with this status.' : 'When you place an order, it will show up here so you can track it.'}
            action={
              status ? (
                <Button variant="outline" onClick={() => go({ status: '', page: 1 })}>
                  View all orders
                </Button>
              ) : (
                <Button asChild>
                  <Link href="/">Start shopping</Link>
                </Button>
              )
            }
          />
        </div>
      ) : (
        <>
          <div className={cn('space-y-3 transition-opacity', q.isFetching && 'opacity-70')}>
            {q.data.items.map((o) => (
              <OrderCard key={o.id} order={o} />
            ))}
          </div>
          <Pagination className="mt-6" page={q.data.page} totalPages={q.data.totalPages} onPage={(p) => go({ page: p })} />
        </>
      )}
    </div>
  );
}
