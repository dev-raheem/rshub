import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const tones = {
  neutral: 'bg-gray-100 text-gray-700',
  brand: 'bg-brand-50 text-brand-700',
  accent: 'bg-accent-50 text-accent-700',
  success: 'bg-success-50 text-success-500',
  warning: 'bg-warning-50 text-amber-700',
  danger: 'bg-danger-50 text-danger-500',
  navy: 'bg-navy-900 text-white',
} as const;

export type BadgeTone = keyof typeof tones;

export function Badge({ tone = 'neutral', className, ...props }: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold', tones[tone], className)} {...props} />;
}

/** Badge tone for an order/shipment status. */
export function statusTone(status: string): BadgeTone {
  if (['DELIVERED', 'REFUNDED', 'APPROVED', 'ACTIVE', 'PAID', 'CAPTURED', 'PROCESSED', 'RESOLVED'].includes(status)) return 'success';
  if (['CANCELLED', 'PAYMENT_FAILED', 'REJECTED', 'FAILED', 'SUSPENDED'].includes(status)) return 'danger';
  if (['PENDING_PAYMENT', 'PENDING_REVIEW', 'PENDING', 'RETURN_REQUESTED', 'PENDING_APPROVAL', 'OPEN', 'DRAFT'].includes(status)) return 'warning';
  if (['SHIPPED', 'OUT_FOR_DELIVERY', 'IN_PROGRESS'].includes(status)) return 'brand';
  return 'neutral';
}
