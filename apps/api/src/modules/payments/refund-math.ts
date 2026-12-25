import type { OrderStatus } from '@rshub/shared';

/** Pure money rules for refunds. All amounts are integer paise. */

export interface MoneyItem {
  status: OrderStatus | string;
  netPaise: number;
}

export interface OrderCharges {
  shippingPaise: number;
  codFeePaise: number;
}

export interface RefundLike {
  amountPaise: number;
  status: 'PENDING' | 'PROCESSED' | 'FAILED' | string;
}

/** Item statuses reached only after the item was handed to the customer (money collected for COD). */
export const POST_DELIVERY_STATUSES: readonly string[] = [
  'DELIVERED',
  'RETURN_REQUESTED',
  'RETURN_APPROVED',
  'RETURNED',
  'REFUND_INITIATED',
  'REFUNDED',
];

const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

/**
 * What a prepaid order owes the customer for cancellations: the net (post-coupon) amount of every
 * cancelled item, plus shipping and the COD fee once the whole order is cancelled (= order total).
 */
export function cancellationRefundTarget(items: readonly MoneyItem[], charges: OrderCharges): number {
  if (items.length === 0) return 0;
  const cancelled = items.filter((i) => i.status === 'CANCELLED');
  const allCancelled = cancelled.length === items.length;
  return sum(cancelled.map((i) => i.netPaise)) + (allCancelled ? charges.shippingPaise + charges.codFeePaise : 0);
}

/** Sum of refunds that count against the captured amount (everything except FAILED). */
export function activeRefundTotal(refunds: readonly RefundLike[]): number {
  return sum(refunds.filter((r) => r.status !== 'FAILED').map((r) => r.amountPaise));
}

/** How much of a captured amount can still be refunded. Never negative. */
export function refundableBalance(capturedPaise: number, refunds: readonly RefundLike[]): number {
  return Math.max(0, capturedPaise - activeRefundTotal(refunds));
}

/** Payment status after refunds: CAPTURED → PARTIALLY_REFUNDED → REFUNDED. */
export function derivePaymentStatus(capturedPaise: number, refunds: readonly RefundLike[]): 'CAPTURED' | 'PARTIALLY_REFUNDED' | 'REFUNDED' {
  const refunded = activeRefundTotal(refunds);
  if (refunded <= 0) return 'CAPTURED';
  return refunded >= capturedPaise ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
}

/**
 * Cash collected on a COD order so far: the net amount of items that reached the customer, plus
 * shipping and COD fee once anything was delivered. Undelivered/cancelled items were never paid for.
 */
export function codCollectedPaise(items: readonly MoneyItem[], charges: OrderCharges): number {
  const delivered = items.filter((i) => POST_DELIVERY_STATUSES.includes(i.status));
  if (delivered.length === 0) return 0;
  return sum(delivered.map((i) => i.netPaise)) + charges.shippingPaise + charges.codFeePaise;
}

/** Refund for returning `returnQty` of `itemQty` units of a line whose customer-paid amount is `netPaise`. */
export function proratedRefundPaise(netPaise: number, itemQty: number, returnQty: number): number {
  if (itemQty <= 0 || returnQty <= 0) return 0;
  if (returnQty >= itemQty) return netPaise;
  return Math.floor((netPaise * returnQty) / itemQty);
}
