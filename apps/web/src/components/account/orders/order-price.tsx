import { formatINR, type OrderDetail } from '@rshub/shared';
import { cn } from '@/lib/utils';

function Row({ label, value, success }: { label: string; value: string; success?: boolean }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <dt className="text-gray-600">{label}</dt>
      <dd className={cn('font-medium tabular-nums text-navy-900', success && 'text-success-500')}>{value}</dd>
    </div>
  );
}

/** Price breakdown of a placed order (OrderDetail.summary, as charged). */
export function OrderPriceRows({ summary, itemCount, className }: { summary: OrderDetail['summary']; itemCount?: number; className?: string }) {
  return (
    <div className={className}>
      <dl>
        <Row label={itemCount ? `Price (${itemCount} ${itemCount === 1 ? 'item' : 'items'})` : 'Items (MRP)'} value={formatINR(summary.itemsMrpPaise)} />
        {summary.productDiscountPaise > 0 && <Row label="Discount" value={`− ${formatINR(summary.productDiscountPaise)}`} success />}
        {summary.couponDiscountPaise > 0 && (
          <Row label={summary.couponCode ? `Coupon (${summary.couponCode})` : 'Coupon discount'} value={`− ${formatINR(summary.couponDiscountPaise)}`} success />
        )}
        <Row label="Delivery charges" value={summary.shippingPaise === 0 ? 'FREE' : formatINR(summary.shippingPaise)} success={summary.shippingPaise === 0} />
        {summary.codFeePaise > 0 && <Row label="Cash on Delivery fee" value={formatINR(summary.codFeePaise)} />}
      </dl>
      <div className="mt-2 flex items-baseline justify-between gap-4 border-t border-dashed border-gray-200 pt-3">
        <span className="font-bold text-navy-900">Order total</span>
        <span className="font-display text-lg font-extrabold text-navy-900 tabular-nums">{formatINR(summary.totalPaise)}</span>
      </div>
      <p className="mt-0.5 text-right text-xs text-gray-500">
        Inclusive of all taxes{summary.taxIncludedPaise > 0 ? ` (GST ${formatINR(summary.taxIncludedPaise)})` : ''}
      </p>
    </div>
  );
}
