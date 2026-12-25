'use client';

import { formatINR } from '@rshub/shared';
import { Check, Clock, MapPin, Package, Truck, Wallet } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { SmartImage } from '@/components/ui/smart-image';
import { formatDate } from '@/lib/utils';
import { AddressBlock } from '../account/address-card';
import { errorCode, friendlyError } from '../account/errors';
import { RequireAuth } from '../account/kit/require-auth';
import { OrderPriceRows } from '../account/orders/order-price';
import { useOrder } from '../account/orders/use-order';
import { recallDeliveryEstimate } from './idempotency';
import { paymentMethodLabel, PAYABLE_STATUSES } from './payment';

export function OrderSuccessPage() {
  return <RequireAuth fallback={<SuccessSkeleton />}>{() => <OrderSuccess />}</RequireAuth>;
}

const noop = () => () => {};

function OrderSuccess() {
  const { id } = useParams<{ id: string }>();
  // pending online payments may still be confirming (webhook): poll briefly
  const order = useOrder(id, { pollWhile: (o) => o.paymentMethod === 'RAZORPAY' && PAYABLE_STATUSES.includes(o.status) });
  const remembered = useSyncExternalStore(noop, () => recallDeliveryEstimate(id), () => null);

  if (order.isPending) return <SuccessSkeleton />;
  if (order.isError) {
    return (
      <div className="container-page py-12">
        {errorCode(order.error) === 'NOT_FOUND' ? (
          <Card className="mx-auto max-w-xl">
            <EmptyState title="Order not found" description="We couldn’t find this order on your account." action={<Button asChild><Link href="/account/orders">View my orders</Link></Button>} />
          </Card>
        ) : (
          <ErrorState title="We couldn’t load your order" description={friendlyError(order.error)} onRetry={() => void order.refetch()} />
        )}
      </div>
    );
  }

  const o = order.data;
  const awaitingPayment = o.paymentMethod === 'RAZORPAY' && PAYABLE_STATUSES.includes(o.status);
  const expected = o.shipments.map((s) => s.expectedDeliveryAt).filter((d): d is string => !!d).sort()[0];
  const estimate = expected ? `Expected by ${formatDate(expected, { weekday: 'short', day: 'numeric', month: 'short' })}` : remembered;
  const itemCount = o.items.reduce((s, i) => s + i.quantity, 0);

  return (
    <div className="container-page py-6 sm:py-10">
      <div className="mx-auto max-w-3xl space-y-5">
        <Card className="relative overflow-hidden text-center">
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-success-50 to-transparent" />
          <Confetti />
          <div className="relative px-5 pt-10 pb-8 sm:px-10">
            {awaitingPayment ? (
              <div className="mx-auto flex size-20 animate-pop items-center justify-center rounded-full bg-warning-50 text-amber-600 ring-8 ring-warning-50/50">
                <Clock className="size-10" aria-hidden />
              </div>
            ) : (
              <div className="mx-auto flex size-20 animate-pop items-center justify-center rounded-full bg-success-500 text-white shadow-lg ring-8 ring-success-50">
                <Check className="size-10" strokeWidth={3} aria-hidden />
              </div>
            )}
            <h1 className="mt-5 font-display text-2xl font-extrabold tracking-tight text-navy-900 sm:text-3xl">
              {awaitingPayment ? 'Waiting for payment confirmation' : 'Order placed successfully!'}
            </h1>
            <p className="mx-auto mt-2 max-w-md text-sm text-gray-600">
              {awaitingPayment
                ? 'We haven’t received confirmation of your payment yet. If you completed it, this usually takes a few seconds.'
                : 'Thank you for shopping with RSHUB. We’ve sent the details to you and will keep you updated at every step.'}
            </p>
            <div className="mx-auto mt-6 grid max-w-xl gap-3 text-left sm:grid-cols-3">
              <Fact icon={<Package />} label="Order number" value={o.orderNumber} />
              <Fact icon={<Wallet />} label="Payment" value={paymentMethodLabel(o.paymentMethod, o.paymentStatus)} />
              <Fact icon={<Truck />} label="Delivery" value={estimate ?? 'We’ll share an estimate once it ships'} />
            </div>
            <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
              {awaitingPayment ? (
                <>
                  <Button asChild size="lg">
                    <Link href={`/pay/${o.id}`}>Complete payment</Link>
                  </Button>
                  <Button size="lg" variant="outline" loading={order.isFetching} onClick={() => void order.refetch()}>
                    Refresh status
                  </Button>
                </>
              ) : (
                <>
                  <Button asChild size="lg" variant="secondary">
                    <Link href={`/account/orders/${o.id}`}>Track order</Link>
                  </Button>
                  <Button asChild size="lg">
                    <Link href="/">Continue shopping</Link>
                  </Button>
                </>
              )}
            </div>
          </div>
        </Card>

        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_300px]">
          <Card className="p-5">
            <h2 className="mb-3 text-base font-bold text-navy-900">
              {itemCount} {itemCount === 1 ? 'item' : 'items'} in this order
            </h2>
            <ul className="divide-y divide-gray-100">
              {o.items.map((i) => (
                <li key={i.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                  <Link href={`/p/${i.slug}`} className="relative size-16 shrink-0 overflow-hidden rounded-xl border border-gray-100 bg-gray-50" tabIndex={-1} aria-hidden>
                    <SmartImage src={i.imageUrl} alt="" fill sizes="64px" className="object-contain p-1" />
                  </Link>
                  <div className="min-w-0 flex-1 text-sm">
                    <Link href={`/p/${i.slug}`} className="line-clamp-2 font-medium text-navy-900 hover:text-brand-700">
                      {i.title}
                    </Link>
                    <p className="mt-0.5 text-xs text-gray-500">{[i.variantTitle, `Qty ${i.quantity}`, `Sold by ${i.sellerName}`].filter(Boolean).join(' · ')}</p>
                  </div>
                  <p className="text-sm font-semibold text-navy-900 tabular-nums">{formatINR(i.lineTotalPaise)}</p>
                </li>
              ))}
            </ul>
          </Card>
          <div className="space-y-5">
            <Card className="p-5">
              <h2 className="mb-2 flex items-center gap-2 text-sm font-bold text-navy-900">
                <MapPin className="size-4 text-brand-600" aria-hidden /> Delivering to
              </h2>
              <AddressBlock address={o.shippingAddress} />
            </Card>
            <Card className="p-5">
              <OrderPriceRows summary={o.summary} itemCount={itemCount} />
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}

function Fact({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-gray-100 bg-gray-50/70 p-3">
      <p className="flex items-center gap-1.5 text-xs font-medium text-gray-500 [&_svg]:size-3.5">
        {icon}
        {label}
      </p>
      <p className="mt-1 text-sm font-semibold break-words text-navy-900">{value}</p>
    </div>
  );
}

/** Decorative, CSS-only celebration dots (static under reduced motion). */
function Confetti() {
  const dots = [
    { l: '8%', t: '18%', c: 'bg-accent-500', s: 'size-2', d: '0ms' },
    { l: '18%', t: '42%', c: 'bg-brand-500', s: 'size-1.5', d: '120ms' },
    { l: '28%', t: '12%', c: 'bg-success-500', s: 'size-2.5', d: '240ms' },
    { l: '72%', t: '14%', c: 'bg-brand-500', s: 'size-2', d: '60ms' },
    { l: '82%', t: '38%', c: 'bg-accent-500', s: 'size-2.5', d: '180ms' },
    { l: '92%', t: '20%', c: 'bg-amber-400', s: 'size-1.5', d: '300ms' },
    { l: '12%', t: '70%', c: 'bg-amber-400', s: 'size-1.5', d: '360ms' },
    { l: '88%', t: '66%', c: 'bg-success-500', s: 'size-2', d: '420ms' },
  ];
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {dots.map((d, i) => (
        <span key={i} className={`absolute animate-pop rounded-full opacity-80 ${d.c} ${d.s}`} style={{ left: d.l, top: d.t, animationDelay: d.d }} />
      ))}
    </div>
  );
}

export function SuccessSkeleton() {
  return (
    <div className="container-page py-10" aria-busy="true" aria-label="Loading your order">
      <div className="mx-auto max-w-3xl space-y-5">
        <Skeleton className="h-80 w-full rounded-2xl" />
        <Skeleton className="h-48 w-full rounded-2xl" />
      </div>
    </div>
  );
}
