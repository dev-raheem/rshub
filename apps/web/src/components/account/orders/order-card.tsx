import { formatINR, type OrderSummary } from '@rshub/shared';
import { ChevronRight, CreditCard } from 'lucide-react';
import Link from 'next/link';
import { Badge, statusTone } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { SmartImage } from '@/components/ui/smart-image';
import { formatDate, STATUS_LABELS } from '@/lib/utils';
import { plural } from '../format';

export function OrderCard({ order }: { order: OrderSummary }) {
  const href = `/account/orders/${order.id}`;
  const awaitingPayment = order.paymentMethod === 'RAZORPAY' && (order.status === 'PENDING_PAYMENT' || order.status === 'PAYMENT_FAILED');
  const first = order.previewItems[0];
  return (
    <article className="group relative rounded-2xl border border-gray-200/80 bg-white p-4 shadow-card transition-shadow hover:shadow-card-hover sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={statusTone(order.status)}>{STATUS_LABELS[order.status]}</Badge>
          <span className="text-xs text-gray-500">
            {order.status === 'DELIVERED' && order.deliveredAt ? `Delivered ${formatDate(order.deliveredAt)}` : `Placed ${formatDate(order.placedAt)}`}
          </span>
        </div>
        <span className="text-xs font-medium text-gray-500">#{order.orderNumber}</span>
      </div>
      <div className="mt-3 flex items-center gap-4">
        <div className="flex shrink-0 -space-x-3">
          {order.previewItems.slice(0, 3).map((p, i) => (
            <span key={i} className="relative size-16 overflow-hidden rounded-xl border-2 border-white bg-gray-50 shadow-sm ring-1 ring-gray-100">
              <SmartImage src={p.imageUrl} alt="" fill sizes="64px" className="object-contain p-1" />
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-1 text-sm font-semibold text-navy-900">
            <Link href={href} className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none">
              {first?.title ?? `Order ${order.orderNumber}`}
            </Link>
          </h3>
          <p className="mt-0.5 text-xs text-gray-500">
            {order.itemCount > 1 ? `+ ${plural(order.itemCount - 1, 'more item')} · ` : ''}
            {order.paymentMethod === 'COD' ? 'Cash on Delivery' : 'Online payment'}
          </p>
          <p className="mt-1 font-bold text-navy-900 tabular-nums">{formatINR(order.totalPaise)}</p>
        </div>
        <ChevronRight className="size-5 shrink-0 text-gray-400 transition-transform group-hover:translate-x-0.5" aria-hidden />
      </div>
      {awaitingPayment && (
        <Link
          href={`/pay/${order.id}`}
          className="relative z-10 mt-3 flex items-center justify-center gap-2 rounded-xl bg-accent-50 px-3 py-2 text-sm font-semibold text-accent-700 hover:bg-accent-100"
        >
          <CreditCard className="size-4" aria-hidden /> Complete payment
        </Link>
      )}
    </article>
  );
}

export function OrderCardSkeleton() {
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-5">
      <div className="flex justify-between">
        <Skeleton className="h-5 w-28 rounded-full" />
        <Skeleton className="h-4 w-24" />
      </div>
      <div className="mt-4 flex gap-4">
        <Skeleton className="size-16 rounded-xl" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-1/3" />
          <Skeleton className="h-4 w-20" />
        </div>
      </div>
    </div>
  );
}
