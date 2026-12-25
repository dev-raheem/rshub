'use client';

import type { NotificationView, Paginated } from '@rshub/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { Pagination } from '@/components/ui/pagination';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { friendlyError } from './errors';
import { relativeTime } from './format';
import { PageHeader } from './kit/page-header';
import { ak } from './query-keys';
import { useNow } from './use-now';

/** Deep link for a notification from its data payload (orderId / returnId / ticketId / url). */
export function notificationHref(n: Pick<NotificationView, 'data'>): string | null {
  const d = n.data ?? {};
  const str = (k: string) => (typeof d[k] === 'string' && d[k] ? (d[k] as string) : null);
  const url = str('url');
  if (url && url.startsWith('/') && !url.startsWith('//')) return url;
  if (str('returnId')) return `/account/returns/${str('returnId')}`;
  if (str('ticketId')) return `/support/tickets/${str('ticketId')}`;
  if (str('orderId')) return `/account/orders/${str('orderId')}`;
  return null;
}

export function NotificationsView() {
  const qc = useQueryClient();
  const now = useNow();
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ak.notifications(page),
    queryFn: () => api<Paginated<NotificationView>>('/notifications', { query: { page, pageSize: 20 } }),
    placeholderData: keepPreviousData,
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['notifications'] });
  const markRead = useMutation({
    mutationFn: (id: string) => api(`/notifications/${id}/read`, { method: 'POST' }),
    onSuccess: refresh,
    onError: (err) => toast.error(friendlyError(err)),
  });
  const markAll = useMutation({
    mutationFn: () => api('/notifications/read-all', { method: 'POST' }),
    onSuccess: () => {
      refresh();
      toast.success('All notifications marked as read');
    },
    onError: (err) => toast.error(friendlyError(err)),
  });
  const unread = q.data?.items.some((n) => !n.readAt) ?? false;

  return (
    <div>
      <PageHeader
        title="Notifications"
        description="Order updates, payment confirmations and account alerts."
        action={
          unread && (
            <Button variant="outline" size="sm" loading={markAll.isPending} onClick={() => markAll.mutate()}>
              <CheckCheck className="size-4" aria-hidden /> Mark all as read
            </Button>
          )
        }
      />
      {q.isPending ? (
        <Card className="divide-y divide-gray-100">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex gap-3 p-4">
              <Skeleton className="size-9 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-3 w-3/4" />
              </div>
            </div>
          ))}
        </Card>
      ) : q.isError ? (
        <ErrorState title="We couldn’t load notifications" description={friendlyError(q.error)} onRetry={() => void q.refetch()} />
      ) : q.data.items.length === 0 ? (
        <Card>
          <EmptyState icon={<Bell />} title="You’re all caught up" description="We’ll let you know here when there’s news about your orders." />
        </Card>
      ) : (
        <>
          <Card className="divide-y divide-gray-100 overflow-hidden">
            {q.data.items.map((n) => {
              const href = notificationHref(n);
              const body = (
                <>
                  <span className={cn('mt-1 flex size-9 shrink-0 items-center justify-center rounded-full', n.readAt ? 'bg-gray-100 text-gray-400' : 'bg-brand-50 text-brand-600')}>
                    <Bell className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn('block text-sm', n.readAt ? 'font-medium text-navy-800' : 'font-bold text-navy-900')}>{n.title}</span>
                    <span className="mt-0.5 block text-sm text-gray-600">{n.body}</span>
                    <span className="mt-1 block text-xs text-gray-500">{now ? relativeTime(n.createdAt, now) : ''}</span>
                  </span>
                  {!n.readAt && <span className="mt-2 size-2.5 shrink-0 rounded-full bg-accent-500" aria-label="Unread" />}
                </>
              );
              const cls = cn('flex w-full gap-3 p-4 text-left transition-colors hover:bg-gray-50', !n.readAt && 'bg-brand-50/30');
              const onOpen = () => !n.readAt && markRead.mutate(n.id);
              return href ? (
                <Link key={n.id} href={href} onClick={onOpen} className={cls}>
                  {body}
                </Link>
              ) : (
                <button key={n.id} type="button" onClick={onOpen} className={cls} aria-label={n.readAt ? undefined : `Mark “${n.title}” as read`}>
                  {body}
                </button>
              );
            })}
          </Card>
          <Pagination className="mt-6" page={q.data.page} totalPages={q.data.totalPages} onPage={setPage} />
        </>
      )}
    </div>
  );
}

