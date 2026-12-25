'use client';

import { formatINR, type PlaceOrderResponse } from '@rshub/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, Clock, CreditCard, Lock, ShieldCheck, TimerOff } from 'lucide-react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Badge, statusTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { SmartImage } from '@/components/ui/smart-image';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { formatDateTime, STATUS_LABELS } from '@/lib/utils';
import { errorCode, friendlyError } from '../account/errors';
import { formatCountdown } from '../account/format';
import { Alert } from '../account/kit/alert';
import { RequireAuth } from '../account/kit/require-auth';
import { OrderPriceRows } from '../account/orders/order-price';
import { useOrder } from '../account/orders/use-order';
import { useNow } from '../account/use-now';
import { extractPaymentInfo, payStateFor } from './payment';
import { useRazorpayPayment } from './use-razorpay-payment';

export function PayPage() {
  return <RequireAuth fallback={<PaySkeleton />}>{() => <Pay />}</RequireAuth>;
}

/** /pay/[orderId]: retry an online payment for a PENDING_PAYMENT / PAYMENT_FAILED order before it expires. */
function Pay() {
  const { orderId } = useParams<{ orderId: string }>();
  const failedParam = useSearchParams().get('failed');
  const qc = useQueryClient();
  const order = useOrder(orderId);
  const razorpay = useRazorpayPayment();
  const [failure, setFailure] = useState<string | null>(failedParam);
  const now = useNow();

  const start = useMutation({
    mutationFn: () => api<PlaceOrderResponse>(`/orders/${encodeURIComponent(orderId)}/pay`, { method: 'POST' }),
    onSuccess: async (res) => {
      const payment = extractPaymentInfo(res);
      if (!payment) {
        setFailure('We couldn’t start the payment. Please try again in a moment.');
        return;
      }
      setFailure(null);
      const outcome = await razorpay.pay(orderId, payment, {
        onDismissed: (reason) => {
          setFailure(reason ?? 'Payment was not completed. You can try again.');
          void qc.invalidateQueries({ queryKey: qk.order(orderId) });
        },
      });
      if (outcome === 'error') void order.refetch();
    },
    onError: (err) => {
      setFailure(friendlyError(err));
      void order.refetch();
    },
  });

  if (order.isPending) return <PaySkeleton />;
  if (order.isError) {
    if (errorCode(order.error) === 'NOT_FOUND') {
      return (
        <div className="container-page py-12">
          <Card className="mx-auto max-w-xl">
            <EmptyState title="Order not found" description="We couldn’t find this order on your account." action={<Button asChild><Link href="/account/orders">View my orders</Link></Button>} />
          </Card>
        </div>
      );
    }
    return (
      <div className="container-page py-12">
        <ErrorState title="We couldn’t load this order" description={friendlyError(order.error)} onRetry={() => void order.refetch()} />
      </div>
    );
  }

  const o = order.data;
  const state = payStateFor(o, now);
  const busy = start.isPending || razorpay.busy;
  const itemCount = o.items.reduce((s, i) => s + i.quantity, 0);

  return (
    <div className="container-page py-6 sm:py-10">
      <div className="mx-auto grid max-w-5xl gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <Card className="overflow-hidden">
          <div className="border-b border-gray-100 bg-gradient-to-br from-navy-900 to-brand-800 px-5 py-6 text-white sm:px-7">
            <p className="text-sm text-gray-300">Order {o.orderNumber}</p>
            <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight">
              {state.kind === 'payable' ? 'Complete your payment' : state.kind === 'paid' ? 'Payment received' : state.kind === 'expired' ? 'Payment window closed' : 'Order status'}
            </h1>
            <p className="mt-1 text-sm text-gray-300">Placed {formatDateTime(o.placedAt)}</p>
          </div>

          <div className="space-y-5 p-5 sm:p-7">
            {state.kind === 'payable' && (
              <>
                {failure && (
                  <Alert tone="danger" title="Payment not completed">
                    {failure} No money has been taken for this attempt. If your account was debited, it will be confirmed or refunded automatically.
                  </Alert>
                )}
                {o.status === 'PAYMENT_FAILED' && !failure && <Alert tone="warning">Your last payment attempt failed. You can try again with any method.</Alert>}
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-accent-100 bg-accent-50/60 p-4">
                  <div>
                    <p className="text-sm text-gray-600">Amount to pay</p>
                    <p className="font-display text-3xl font-extrabold text-navy-900 tabular-nums">{formatINR(o.summary.totalPaise)}</p>
                  </div>
                  {state.secondsLeft !== null && (
                    <div className="text-right" aria-live="off">
                      <p className="flex items-center justify-end gap-1.5 text-sm text-gray-600">
                        <Clock className="size-4" aria-hidden /> Reserved for you for
                      </p>
                      <p className="font-display text-2xl font-extrabold text-accent-600 tabular-nums" role="timer" aria-label={`${Math.ceil(state.secondsLeft / 60)} minutes left to pay`}>
                        {formatCountdown(state.secondsLeft)}
                      </p>
                    </div>
                  )}
                </div>
                <Button size="lg" fullWidth loading={busy} onClick={() => start.mutate()}>
                  <Lock className="size-4" aria-hidden />
                  {razorpay.phase === 'verifying' ? 'Confirming payment…' : `Pay ${formatINR(o.summary.totalPaise)} securely`}
                </Button>
                <p className="flex items-center justify-center gap-2 text-xs text-gray-500">
                  <CreditCard className="size-4" aria-hidden /> UPI · Cards · Net banking · Wallets, secured by Razorpay
                </p>
              </>
            )}

            {state.kind === 'expired' && (
              <div className="text-center">
                <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-warning-50 text-amber-600">
                  <TimerOff className="size-7" aria-hidden />
                </div>
                <p className="mt-3 font-semibold text-navy-900">This order wasn’t paid in time and has been cancelled.</p>
                <p className="mt-1 text-sm text-gray-600">The items were released back to stock. If any amount was debited, it will be refunded automatically to the original payment method.</p>
                <div className="mt-5 flex flex-wrap justify-center gap-3">
                  <Button asChild>
                    <Link href="/cart">Go to cart</Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link href={`/account/orders/${o.id}`}>View order</Link>
                  </Button>
                </div>
              </div>
            )}

            {(state.kind === 'paid' || state.kind === 'cod' || state.kind === 'cancelled') && (
              <div className="text-center">
                <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-success-50 text-green-700">
                  <CircleCheck className="size-7" aria-hidden />
                </div>
                <p className="mt-3 font-semibold text-navy-900">
                  {state.kind === 'cancelled' ? 'This order was cancelled.' : 'No payment is due for this order.'}
                </p>
                <p className="mt-1 text-sm text-gray-600">
                  Current status: <Badge tone={statusTone(o.status)}>{STATUS_LABELS[o.status]}</Badge>
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-3">
                  <Button asChild variant="secondary">
                    <Link href={`/account/orders/${o.id}`}>View order details</Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link href="/">Continue shopping</Link>
                  </Button>
                </div>
              </div>
            )}

            <div>
              <h2 className="mb-2 text-sm font-bold text-navy-900">Items in this order</h2>
              <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100">
                {o.items.map((i) => (
                  <li key={i.id} className="flex gap-3 p-3">
                    <div className="relative size-14 shrink-0 overflow-hidden rounded-lg border border-gray-100 bg-gray-50">
                      <SmartImage src={i.imageUrl} alt="" fill sizes="56px" className="object-contain p-1" />
                    </div>
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="line-clamp-1 font-medium text-navy-900">{i.title}</p>
                      <p className="text-xs text-gray-500">{[i.variantTitle, `Qty ${i.quantity}`].filter(Boolean).join(' · ')}</p>
                    </div>
                    <p className="text-sm font-semibold text-navy-900 tabular-nums">{formatINR(i.lineTotalPaise)}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="mb-2 text-xs font-bold tracking-wider text-gray-500 uppercase">Price details</h2>
          <OrderPriceRows summary={o.summary} itemCount={itemCount} />
          <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-gray-500">
            <ShieldCheck className="size-3.5 text-success-500" aria-hidden /> Payments are verified with Razorpay before confirming
          </p>
        </Card>
      </div>
    </div>
  );
}

export function PaySkeleton() {
  return (
    <div className="container-page py-10" aria-busy="true" aria-label="Loading payment">
      <div className="mx-auto grid max-w-5xl gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Skeleton className="h-[420px] w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    </div>
  );
}
