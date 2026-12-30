'use client';

import { formatINR, RETURN_REASON_LABELS, STATUS_LABELS, type OrderDetail, type OrderItemView, type ProductDetail, type ShipmentView } from '@rshub/shared';
import { useMutation } from '@tanstack/react-query';
import { Check, CircleHelp, CreditCard, Download, ExternalLink, MapPin, Package, RefreshCw, RotateCcw, ShoppingCart, Star, Truck, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge, statusTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { SmartImage } from '@/components/ui/smart-image';
import { useAddToCart } from '@/hooks/use-cart';
import { api } from '@/lib/api';
import { cn, formatDate, formatDateTime } from '@/lib/utils';
import { paymentMethodLabel, paymentStatusLabel } from '../../checkout/payment';
import { AddressBlock } from '../address-card';
import { errorCode, friendlyError } from '../errors';
import { useNow } from '../use-now';
import { CancelOrderDialog, ReturnItemDialog, ReviewDialog } from './order-dialogs';
import { invoiceHref, itemsForShipment, returnWindowOpen, sortEvents, timelineSteps, unassignedItems } from './order-logic';
import { OrderPriceRows } from './order-price';
import { useOrder } from './use-order';

type Action = { kind: 'cancel'; itemId: string | null } | { kind: 'return'; item: OrderItemView } | { kind: 'review'; item: OrderItemView } | null;

export function OrderDetailView() {
  const { id } = useParams<{ id: string }>();
  const order = useOrder(id);
  const [action, setAction] = useState<Action>(null);

  if (order.isPending) return <OrderDetailSkeleton />;
  if (order.isError) {
    return errorCode(order.error) === 'NOT_FOUND' ? (
      <Card>
        <EmptyState
          icon={<Package />}
          title="Order not found"
          description="This order doesn’t exist or belongs to another account."
          action={
            <Button asChild variant="secondary">
              <Link href="/account/orders">Back to my orders</Link>
            </Button>
          }
        />
      </Card>
    ) : (
      <ErrorState title="We couldn’t load this order" description={friendlyError(order.error)} onRetry={() => void order.refetch()} />
    );
  }

  const o = order.data;
  const itemCount = o.items.reduce((s, i) => s + i.quantity, 0);
  const awaitingPayment = o.paymentMethod === 'RAZORPAY' && (o.status === 'PENDING_PAYMENT' || o.status === 'PAYMENT_FAILED');
  const loose = unassignedItems(o);

  return (
    <div className="space-y-5">
      <nav aria-label="Breadcrumb" className="text-sm text-gray-500">
        <Link href="/account/orders" className="hover:text-brand-700">
          My orders
        </Link>
        <span className="mx-1.5" aria-hidden>
          /
        </span>
        <span className="font-medium text-navy-800" aria-current="page">
          {o.orderNumber}
        </span>
      </nav>

      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-extrabold tracking-tight text-navy-900">Order {o.orderNumber}</h1>
              <Badge tone={statusTone(o.status)}>{STATUS_LABELS[o.status]}</Badge>
            </div>
            <p className="mt-1 text-sm text-gray-600">
              Placed on {formatDateTime(o.placedAt)} · {itemCount} {itemCount === 1 ? 'item' : 'items'}
            </p>
            {o.cancelReason && <p className="mt-1 text-sm text-gray-600">Cancellation reason: {o.cancelReason}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {awaitingPayment && (
              <Button asChild>
                <Link href={`/pay/${o.id}`}>
                  <CreditCard className="size-4" aria-hidden /> Complete payment
                </Link>
              </Button>
            )}
            {o.canCancel && (
              <Button variant="outline" onClick={() => setAction({ kind: 'cancel', itemId: null })}>
                <XCircle className="size-4" aria-hidden /> Cancel order
              </Button>
            )}
            <Button asChild variant="ghost">
              <Link href={`/support/tickets/new?orderId=${encodeURIComponent(o.id)}`}>
                <CircleHelp className="size-4" aria-hidden /> Need help?
              </Link>
            </Button>
          </div>
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start">
        <div className="space-y-5">
          {o.shipments.map((s, idx) => (
            <ShipmentCard key={s.id} order={o} shipment={s} index={idx} total={o.shipments.length} onAction={setAction} />
          ))}
          {loose.length > 0 && (
            <Card className="p-5">
              <ItemList order={o} items={loose} onAction={setAction} />
            </Card>
          )}
          {o.refunds.length > 0 && (
            <Card className="p-5">
              <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-navy-900">
                <RefreshCw className="size-[18px] text-brand-600" aria-hidden /> Refunds
              </h2>
              <ul className="divide-y divide-gray-100">
                {o.refunds.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                    <div>
                      <p className="font-semibold text-navy-900 tabular-nums">{formatINR(r.amountPaise)}</p>
                      <p className="text-xs text-gray-500">
                        {r.reason ?? 'Refund'} · initiated {formatDate(r.createdAt)}
                        {r.processedAt ? ` · credited ${formatDate(r.processedAt)}` : ''}
                      </p>
                    </div>
                    <Badge tone={statusTone(r.status)}>{r.status === 'PENDING' ? 'In progress' : r.status === 'PROCESSED' ? 'Refunded' : 'Failed'}</Badge>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-gray-500">Refunds reach the original payment method in 5–7 business days after processing.</p>
            </Card>
          )}
        </div>

        <aside className="space-y-5">
          <Card className="p-5">
            <h2 className="mb-2 text-sm font-bold text-navy-900">Payment</h2>
            <p className="text-sm text-gray-600">
              {paymentMethodLabel(o.paymentMethod, o.paymentStatus)} · <span className="font-medium text-navy-900">{paymentStatusLabel(o.paymentMethod, o.paymentStatus)}</span>
            </p>
            <div className="mt-3 border-t border-gray-100 pt-3">
              <OrderPriceRows summary={o.summary} itemCount={itemCount} />
            </div>
          </Card>
          <Card className="p-5">
            <h2 className="mb-2 flex items-center gap-2 text-sm font-bold text-navy-900">
              <MapPin className="size-4 text-brand-600" aria-hidden /> Delivery address
            </h2>
            <AddressBlock address={o.shippingAddress} />
          </Card>
        </aside>
      </div>

      {action?.kind === 'cancel' && (
        <CancelOrderDialog order={o} open onOpenChange={(v) => !v && setAction(null)} initialItemId={action.itemId} key={`c-${action.itemId}`} />
      )}
      {action?.kind === 'return' && <ReturnItemDialog order={o} item={action.item} open onOpenChange={(v) => !v && setAction(null)} key={`r-${action.item.id}`} />}
      {action?.kind === 'review' && <ReviewDialog order={o} item={action.item} open onOpenChange={(v) => !v && setAction(null)} key={`v-${action.item.id}`} />}
    </div>
  );
}

function ShipmentCard({ order, shipment, index, total, onAction }: { order: OrderDetail; shipment: ShipmentView; index: number; total: number; onAction: (a: Action) => void }) {
  const steps = timelineSteps(shipment);
  const events = sortEvents(shipment.events).reverse();
  const [showEvents, setShowEvents] = useState(false);
  const items = itemsForShipment(order, shipment);

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 bg-gray-50/60 px-5 py-3.5">
        <div className="flex items-center gap-2">
          <Package className="size-[18px] text-brand-600" aria-hidden />
          <h2 className="text-sm font-bold text-navy-900">
            {total > 1 ? `Package ${index + 1} of ${total}` : 'Your package'} <span className="font-normal text-gray-500">· Sold by {shipment.sellerName}</span>
          </h2>
        </div>
        <Badge tone={statusTone(shipment.status)}>{STATUS_LABELS[shipment.status]}</Badge>
      </div>

      <div className="space-y-5 p-5">
        {shipment.status === 'DELIVERED' && shipment.deliveredAt ? (
          <p className="text-sm font-semibold text-success-500">Delivered on {formatDate(shipment.deliveredAt, { weekday: 'long', day: 'numeric', month: 'short' })}</p>
        ) : shipment.expectedDeliveryAt && shipment.status !== 'CANCELLED' ? (
          <p className="text-sm font-semibold text-navy-900">Arriving by {formatDate(shipment.expectedDeliveryAt, { weekday: 'long', day: 'numeric', month: 'short' })}</p>
        ) : null}

        {steps.length > 0 && <TrackingSteps steps={steps} cancelled={shipment.status === 'CANCELLED'} />}

        {(shipment.courierName || shipment.awbCode || shipment.invoiceAvailable) && (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl bg-gray-50 px-4 py-3 text-sm">
            {shipment.courierName && (
              <span className="flex items-center gap-2 text-gray-600">
                <Truck className="size-4" aria-hidden /> <span className="font-medium text-navy-900">{shipment.courierName}</span>
              </span>
            )}
            {shipment.awbCode && (
              <span className="text-gray-600">
                AWB <span className="font-mono font-medium text-navy-900">{shipment.awbCode}</span>
              </span>
            )}
            {shipment.trackingUrl && (
              <a href={shipment.trackingUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:underline">
                Track on courier site <ExternalLink className="size-3.5" aria-hidden />
              </a>
            )}
            {shipment.invoiceAvailable && (
              <a href={invoiceHref(order.id, shipment.id)} download className="ml-auto inline-flex items-center gap-1.5 font-semibold text-brand-600 hover:underline">
                <Download className="size-4" aria-hidden /> Download invoice
              </a>
            )}
          </div>
        )}

        {events.length > 0 && (
          <div>
            <button type="button" onClick={() => setShowEvents((v) => !v)} aria-expanded={showEvents} className="text-sm font-semibold text-brand-600 hover:underline">
              {showEvents ? 'Hide tracking history' : `See all updates (${events.length})`}
            </button>
            {showEvents && (
              <ol className="mt-3 space-y-0 border-l-2 border-gray-100 pl-5">
                {events.map((e, i) => (
                  <li key={i} className="relative pb-4 last:pb-0">
                    <span className={cn('absolute top-1 -left-[27px] size-3 rounded-full ring-4 ring-white', i === 0 ? 'bg-brand-600' : 'bg-gray-300')} aria-hidden />
                    <p className="text-sm font-medium text-navy-900">{e.description}</p>
                    <p className="text-xs text-gray-500">
                      {formatDateTime(e.occurredAt)}
                      {e.location ? ` · ${e.location}` : ''}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}

        <ItemList order={order} items={items} onAction={onAction} />
      </div>
    </Card>
  );
}

function TrackingSteps({ steps, cancelled }: { steps: ReturnType<typeof timelineSteps>; cancelled: boolean }) {
  return (
    <ol className="grid gap-0 sm:flex sm:items-start" aria-label="Delivery progress">
      {steps.map((s, i) => (
        <li key={s.status} className="relative flex gap-3 pb-4 last:pb-0 sm:flex-1 sm:flex-col sm:items-center sm:gap-2 sm:pb-0 sm:text-center">
          {i < steps.length - 1 && (
            <span
              aria-hidden
              className={cn(
                'absolute top-7 left-3 h-[calc(100%-1.25rem)] w-0.5 sm:top-3 sm:left-[calc(50%+0.9rem)] sm:h-0.5 sm:w-[calc(100%-1.8rem)]',
                steps[i + 1]!.state !== 'upcoming' ? 'bg-success-500' : 'bg-gray-200',
              )}
            />
          )}
          <span
            className={cn(
              'relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full',
              s.state === 'done' ? 'bg-success-500 text-white' : s.state === 'current' ? 'bg-brand-600 text-white ring-4 ring-brand-100' : 'border-2 border-gray-200 bg-white',
            )}
            aria-hidden
          >
            {s.state === 'done' ? <Check className="size-3.5" strokeWidth={3} /> : s.state === 'current' ? <span className="size-2 rounded-full bg-white" /> : null}
          </span>
          <span className="min-w-0">
            <span className={cn('block text-sm font-semibold', s.state === 'upcoming' ? 'text-gray-400' : 'text-navy-900')}>
              {s.label}
              <span className="sr-only">{s.state === 'done' ? ' (completed)' : s.state === 'current' ? ' (current)' : ' (upcoming)'}</span>
            </span>
            {s.at && <span className="block text-xs text-gray-500">{formatDate(s.at, { day: 'numeric', month: 'short' })}</span>}
          </span>
        </li>
      ))}
      {cancelled && (
        <li className="flex gap-3 sm:flex-1 sm:flex-col sm:items-center sm:gap-2 sm:text-center">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-danger-500 text-white" aria-hidden>
            <XCircle className="size-4" />
          </span>
          <span className="text-sm font-semibold text-danger-500">Cancelled</span>
        </li>
      )}
    </ol>
  );
}

function ItemList({ order, items, onAction }: { order: OrderDetail; items: OrderItemView[]; onAction: (a: Action) => void }) {
  const now = useNow();
  return (
    <ul className="divide-y divide-gray-100">
      {items.map((i) => (
        <li key={i.id} className="flex gap-4 py-4 first:pt-0 last:pb-0">
          <Link href={`/p/${i.slug}`} className="relative size-20 shrink-0 overflow-hidden rounded-xl border border-gray-100 bg-gray-50" tabIndex={-1} aria-hidden>
            <SmartImage src={i.imageUrl} alt="" fill sizes="80px" className="object-contain p-1" />
          </Link>
          <div className="min-w-0 flex-1">
            <div className="flex flex-col gap-1 sm:flex-row sm:justify-between sm:gap-4">
              <div className="min-w-0">
                <Link href={`/p/${i.slug}`} className="line-clamp-2 text-sm font-semibold text-navy-900 hover:text-brand-700">
                  {i.title}
                </Link>
                <p className="mt-0.5 text-xs text-gray-500">{[i.variantTitle, `Qty ${i.quantity}`].filter(Boolean).join(' · ')}</p>
              </div>
              <p className="shrink-0 text-sm font-bold text-navy-900 tabular-nums">{formatINR(i.lineTotalPaise)}</p>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <Badge tone={statusTone(i.status)}>{STATUS_LABELS[i.status]}</Badge>
              {i.returnRequest && (
                <Link href={`/account/returns/${i.returnRequest.id}`} className="text-xs font-semibold text-brand-600 hover:underline">
                  Return {i.returnRequest.status.toLowerCase().replace(/_/g, ' ')} · {RETURN_REASON_LABELS[i.returnRequest.reason]}
                </Link>
              )}
              {i.canReturn && i.returnWindowEndsAt && <span className="text-xs text-gray-500">Return window closes {formatDate(i.returnWindowEndsAt)}</span>}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {i.canCancel && !order.canCancel && (
                <Button size="sm" variant="outline" onClick={() => onAction({ kind: 'cancel', itemId: i.id })}>
                  <XCircle className="size-4" aria-hidden /> Cancel item
                </Button>
              )}
              {i.canCancel && order.canCancel && order.items.filter((x) => x.canCancel).length > 1 && (
                <Button size="sm" variant="outline" onClick={() => onAction({ kind: 'cancel', itemId: i.id })}>
                  <XCircle className="size-4" aria-hidden /> Cancel item
                </Button>
              )}
              {now !== null && returnWindowOpen(i, now) && !i.returnRequest && (
                <Button size="sm" variant="outline" onClick={() => onAction({ kind: 'return', item: i })}>
                  <RotateCcw className="size-4" aria-hidden /> Return
                </Button>
              )}
              {i.canReview && (
                <Button size="sm" variant="outline" onClick={() => onAction({ kind: 'review', item: i })}>
                  <Star className="size-4" aria-hidden /> Write a review
                </Button>
              )}
              <BuyAgainButton item={i} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Order items carry the SKU, not the variant id: resolve the live variant from the product, then add it. */
function BuyAgainButton({ item }: { item: OrderItemView }) {
  const add = useAddToCart();
  const resolve = useMutation({
    mutationFn: () => api<ProductDetail>(`/products/${encodeURIComponent(item.slug)}`),
    onSuccess: (p) => {
      const v = p.variants.find((x) => x.sku === item.sku) ?? p.variants.find((x) => x.isDefault) ?? null;
      if (!v || !v.inStock) {
        toast.error('This item is currently out of stock.');
        return;
      }
      add.mutate({ variantId: v.id, quantity: 1 });
    },
    onError: (err) => toast.error(errorCode(err) === 'NOT_FOUND' ? 'This product is no longer available.' : friendlyError(err)),
  });
  return (
    <Button size="sm" variant="subtle" loading={resolve.isPending || add.isPending} onClick={() => resolve.mutate()}>
      <ShoppingCart className="size-4" aria-hidden /> Buy again
    </Button>
  );
}

export function OrderDetailSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading order">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-28 w-full rounded-2xl" />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Skeleton className="h-96 w-full rounded-2xl" />
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    </div>
  );
}
