'use client';

import { formatINR, RETURN_REASON_LABELS, type Paginated, type ReturnRequestView, type ReturnStatus } from '@rshub/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { Pagination } from '@/components/ui/pagination';
import { Skeleton } from '@/components/ui/skeleton';
import { SmartImage } from '@/components/ui/smart-image';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { cn, formatDate, formatDateTime } from '@/lib/utils';
import { errorCode, friendlyError } from './errors';
import { ConfirmDialog } from './kit/confirm-dialog';
import { PageHeader } from './kit/page-header';
import { ak } from './query-keys';

export const RETURN_STATUS_LABELS: Record<ReturnStatus, string> = {
  REQUESTED: 'Requested',
  APPROVED: 'Approved · pickup pending',
  REJECTED: 'Rejected',
  PICKED_UP: 'Picked up',
  RECEIVED: 'Received by seller',
  REFUND_INITIATED: 'Refund initiated',
  REFUNDED: 'Refunded',
  CANCELLED: 'Withdrawn',
};

export function returnTone(s: ReturnStatus): BadgeTone {
  if (s === 'REFUNDED') return 'success';
  if (s === 'REJECTED' || s === 'CANCELLED') return s === 'REJECTED' ? 'danger' : 'neutral';
  if (s === 'REQUESTED') return 'warning';
  return 'brand';
}

/** The customer-facing return journey. */
const RETURN_STEPS: ReturnStatus[] = ['REQUESTED', 'APPROVED', 'PICKED_UP', 'RECEIVED', 'REFUND_INITIATED', 'REFUNDED'];

export function ReturnsList() {
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ak.returns(page),
    queryFn: () => api<Paginated<ReturnRequestView>>('/returns', { query: { page, pageSize: 10 } }),
    placeholderData: keepPreviousData,
  });
  return (
    <div>
      <PageHeader title="Returns & refunds" description="Track your return requests and refunds." />
      {q.isPending ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 w-full rounded-2xl" />
          ))}
        </div>
      ) : q.isError ? (
        <ErrorState title="We couldn’t load your returns" description={friendlyError(q.error)} onRetry={() => void q.refetch()} />
      ) : q.data.items.length === 0 ? (
        <Card>
          <EmptyState
            icon={<RotateCcw />}
            title="No returns yet"
            description="You can return eligible items from the order details page within the return window."
            action={
              <Button asChild variant="secondary">
                <Link href="/account/orders?status=DELIVERED">View delivered orders</Link>
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <ul className={cn('space-y-3', q.isFetching && 'opacity-70')}>
            {q.data.items.map((r) => (
              <li key={r.id}>
                <Link href={`/account/returns/${r.id}`} className="group flex items-center gap-4 rounded-2xl border border-gray-200/80 bg-white p-4 shadow-card transition-shadow hover:shadow-card-hover">
                  <span className="relative size-16 shrink-0 overflow-hidden rounded-xl border border-gray-100 bg-gray-50">
                    <SmartImage src={r.imageUrl} alt="" fill sizes="64px" className="object-contain p-1" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-1 text-sm font-semibold text-navy-900">{r.productTitle}</span>
                    <span className="mt-0.5 block text-xs text-gray-500">
                      Order {r.orderNumber} · {RETURN_REASON_LABELS[r.reason]} · Requested {formatDate(r.createdAt)}
                    </span>
                    <span className="mt-1.5 flex flex-wrap items-center gap-2">
                      <Badge tone={returnTone(r.status)}>{RETURN_STATUS_LABELS[r.status]}</Badge>
                      {r.refundAmountPaise > 0 && <span className="text-xs font-medium text-gray-600">Refund {formatINR(r.refundAmountPaise)}</span>}
                    </span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-gray-400 transition-transform group-hover:translate-x-0.5" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
          <Pagination className="mt-6" page={q.data.page} totalPages={q.data.totalPages} onPage={setPage} />
        </>
      )}
    </div>
  );
}

export function ReturnDetail() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const q = useQuery({ queryKey: ak.returnDetail(id), queryFn: () => api<ReturnRequestView>(`/returns/${encodeURIComponent(id)}`) });
  const cancel = useMutation({
    mutationFn: () => api<ReturnRequestView>(`/returns/${encodeURIComponent(id)}/cancel`, { method: 'POST' }),
    onSuccess: (r) => {
      qc.setQueryData(ak.returnDetail(id), r);
      void qc.invalidateQueries({ queryKey: ['returns'] });
      void qc.invalidateQueries({ queryKey: qk.order(r.orderId) });
      void qc.invalidateQueries({ queryKey: ['orders'] });
      toast.success('Return request withdrawn');
      setConfirm(false);
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  if (q.isPending) return <Skeleton className="h-80 w-full rounded-2xl" />;
  if (q.isError) {
    return errorCode(q.error) === 'NOT_FOUND' ? (
      <Card>
        <EmptyState title="Return not found" action={<Button asChild variant="secondary"><Link href="/account/returns">All returns</Link></Button>} />
      </Card>
    ) : (
      <ErrorState title="We couldn’t load this return" description={friendlyError(q.error)} onRetry={() => void q.refetch()} />
    );
  }
  const r = q.data;
  const stepIdx = RETURN_STEPS.indexOf(r.status);
  const closed = r.status === 'REJECTED' || r.status === 'CANCELLED';

  return (
    <div className="space-y-5">
      <nav aria-label="Breadcrumb" className="text-sm text-gray-500">
        <Link href="/account/returns" className="hover:text-brand-700">
          Returns
        </Link>
        <span className="mx-1.5" aria-hidden>
          /
        </span>
        <span className="font-medium text-navy-800">{r.productTitle}</span>
      </nav>
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start gap-4">
          <span className="relative size-20 shrink-0 overflow-hidden rounded-xl border border-gray-100 bg-gray-50">
            <SmartImage src={r.imageUrl} alt="" fill sizes="80px" className="object-contain p-1" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-xl font-extrabold text-navy-900">{r.productTitle}</h1>
            <p className="mt-1 text-sm text-gray-600">
              Qty {r.quantity} · Order{' '}
              <Link href={`/account/orders/${r.orderId}`} className="font-semibold text-brand-600 hover:underline">
                {r.orderNumber}
              </Link>
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge tone={returnTone(r.status)}>{RETURN_STATUS_LABELS[r.status]}</Badge>
              <span className="text-xs text-gray-500">Updated {formatDateTime(r.updatedAt)}</span>
            </div>
          </div>
          {r.status === 'REQUESTED' && (
            <Button variant="outline" onClick={() => setConfirm(true)}>
              Withdraw request
            </Button>
          )}
        </div>

        {!closed && stepIdx >= 0 && (
          <ol className="mt-6 grid grid-cols-3 gap-y-4 sm:grid-cols-6" aria-label="Return progress">
            {RETURN_STEPS.map((s, i) => (
              <li key={s} className="flex flex-col items-center gap-1.5 text-center">
                <span
                  className={cn('flex size-7 items-center justify-center rounded-full text-xs font-bold', i <= stepIdx ? 'bg-success-500 text-white' : 'bg-gray-100 text-gray-400')}
                  aria-hidden
                >
                  {i + 1}
                </span>
                <span className={cn('text-xs font-medium', i <= stepIdx ? 'text-navy-900' : 'text-gray-400')}>
                  {RETURN_STATUS_LABELS[s].split(' · ')[0]}
                  <span className="sr-only">{i <= stepIdx ? ' (done)' : ''}</span>
                </span>
              </li>
            ))}
          </ol>
        )}

        <dl className="mt-6 grid gap-4 border-t border-gray-100 pt-5 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-gray-500">Reason</dt>
            <dd className="mt-0.5 font-medium text-navy-900">{RETURN_REASON_LABELS[r.reason]}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Refund amount</dt>
            <dd className="mt-0.5 font-medium text-navy-900 tabular-nums">{formatINR(r.refundAmountPaise)}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Requested on</dt>
            <dd className="mt-0.5 font-medium text-navy-900">{formatDateTime(r.createdAt)}</dd>
          </div>
          {r.comment && (
            <div className="sm:col-span-3">
              <dt className="text-gray-500">Your comments</dt>
              <dd className="mt-0.5 whitespace-pre-line text-navy-900">{r.comment}</dd>
            </div>
          )}
        </dl>
        {r.status === 'REJECTED' && (
          <p className="mt-4 rounded-xl bg-gray-50 px-3 py-2 text-sm text-gray-600">
            The seller declined this return. If you disagree,{' '}
            <Link href={`/support/tickets/new?orderId=${encodeURIComponent(r.orderId)}`} className="font-semibold text-brand-600 hover:underline">
              contact support
            </Link>
            .
          </p>
        )}
      </Card>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Withdraw this return?"
        confirmLabel="Withdraw"
        loading={cancel.isPending}
        onConfirm={() => cancel.mutate()}
        description="You can request a return again while the return window is open."
      />
    </div>
  );
}
