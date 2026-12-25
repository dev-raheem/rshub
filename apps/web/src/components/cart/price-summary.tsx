import { formatINR, type PriceSummary } from '@rshub/shared';
import { BadgePercent } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type Coupon = { code: string; applied: boolean; discountPaise: number } | null | undefined;

function Row({ label, value, tone, hint }: { label: ReactNode; value: ReactNode; tone?: 'success' | 'muted'; hint?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5 text-sm">
      <dt className="text-gray-600">
        {label}
        {hint && <span className="block text-xs text-gray-500">{hint}</span>}
      </dt>
      <dd className={cn('font-medium tabular-nums text-navy-900', tone === 'success' && 'text-success-500')}>{value}</dd>
    </div>
  );
}

/** Price breakdown shown by the server (never computed here): cart, checkout review and pay pages. */
export function PriceSummaryRows({ summary, coupon, className }: { summary: PriceSummary; coupon?: Coupon; className?: string }) {
  return (
    <div className={className}>
      <dl>
        <Row label={`Price (${summary.itemCount} ${summary.itemCount === 1 ? 'item' : 'items'})`} value={formatINR(summary.itemsMrpPaise)} />
        {summary.productDiscountPaise > 0 && <Row label="Discount" value={`− ${formatINR(summary.productDiscountPaise)}`} tone="success" />}
        {summary.couponDiscountPaise > 0 && (
          <Row label={coupon?.code ? `Coupon (${coupon.code})` : 'Coupon discount'} value={`− ${formatINR(summary.couponDiscountPaise)}`} tone="success" />
        )}
        <Row
          label="Delivery charges"
          value={summary.shippingPaise === 0 ? <span className="font-semibold text-success-500">FREE</span> : formatINR(summary.shippingPaise)}
        />
        {summary.codFeePaise > 0 && <Row label="Cash on Delivery fee" value={formatINR(summary.codFeePaise)} />}
      </dl>
      <div className="mt-2 flex items-baseline justify-between gap-4 border-t border-dashed border-gray-200 pt-3">
        <span className="text-base font-bold text-navy-900">Total amount</span>
        <span className="font-display text-xl font-extrabold text-navy-900 tabular-nums">{formatINR(summary.totalPaise)}</span>
      </div>
      <p className="mt-0.5 text-right text-xs text-gray-500">
        Inclusive of all taxes{summary.taxIncludedPaise > 0 ? ` (GST ${formatINR(summary.taxIncludedPaise)})` : ''}
      </p>
      {summary.savingsPaise > 0 && (
        <p className="mt-3 flex items-center gap-2 rounded-xl bg-success-50 px-3 py-2 text-sm font-semibold text-green-800">
          <BadgePercent className="size-4 shrink-0" aria-hidden />
          You save {formatINR(summary.savingsPaise)} on this order
        </p>
      )}
    </div>
  );
}
