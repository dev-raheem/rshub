import type { OrderDetail, OrderStatus, PaymentMethod, PaymentStatus, PlaceOrderResponse } from '@rshub/shared';

export type PaymentInfo = NonNullable<PlaceOrderResponse['payment']>;

function isPaymentInfo(v: unknown): v is PaymentInfo {
  if (!v || typeof v !== 'object') return false;
  const p = v as Partial<PaymentInfo>;
  return typeof p.keyId === 'string' && typeof p.razorpayOrderId === 'string' && typeof p.amountPaise === 'number';
}

/** POST /orders/:id/pay is documented as "payment info": accept the bare object, { payment } or a PlaceOrderResponse. */
export function extractPaymentInfo(res: unknown): PaymentInfo | null {
  if (isPaymentInfo(res)) return res;
  if (res && typeof res === 'object' && 'payment' in res) {
    const p = (res as { payment: unknown }).payment;
    if (isPaymentInfo(p)) return p;
  }
  return null;
}

export const PAYABLE_STATUSES: readonly OrderStatus[] = ['PENDING_PAYMENT', 'PAYMENT_FAILED'];

export type PayState =
  | { kind: 'payable'; secondsLeft: number | null }
  | { kind: 'paid' }
  | { kind: 'expired' }
  | { kind: 'cod' }
  | { kind: 'cancelled' };

/** What the retry-payment page should show for an order at a given time. */
export function payStateFor(order: Pick<OrderDetail, 'status' | 'paymentMethod' | 'paymentStatus' | 'expiresAt'>, nowMs: number | null): PayState {
  if (order.paymentMethod === 'COD') return { kind: 'cod' };
  if (order.paymentStatus === 'CAPTURED' || order.paymentStatus === 'AUTHORIZED') return { kind: 'paid' };
  if (order.status === 'CANCELLED') return order.expiresAt ? { kind: 'expired' } : { kind: 'cancelled' };
  if (!PAYABLE_STATUSES.includes(order.status)) return { kind: 'paid' };
  if (order.expiresAt && nowMs !== null) {
    const left = Math.floor((new Date(order.expiresAt).getTime() - nowMs) / 1000);
    if (left <= 0) return { kind: 'expired' };
    return { kind: 'payable', secondsLeft: left };
  }
  return { kind: 'payable', secondsLeft: null };
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  RAZORPAY: 'Paid online (Razorpay)',
  COD: 'Cash on Delivery',
};

export function paymentMethodLabel(method: PaymentMethod, status?: PaymentStatus): string {
  if (method === 'COD') return 'Cash on Delivery';
  if (status === 'CAPTURED' || status === 'AUTHORIZED' || status === 'REFUNDED' || status === 'PARTIALLY_REFUNDED') return 'Paid online';
  return 'Online payment';
}

/** Status label in context: a cancelled Cash-on-Delivery order was simply never collected, not "failed". */
export function paymentStatusLabel(method: PaymentMethod, status: PaymentStatus): string {
  if (method === 'COD' && status === 'FAILED') return 'Not collected';
  return PAYMENT_STATUS_LABELS[status];
}

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  PENDING: 'Pending',
  CREATED: 'Awaiting payment',
  AUTHORIZED: 'Authorised',
  CAPTURED: 'Paid',
  FAILED: 'Failed',
  REFUNDED: 'Refunded',
  PARTIALLY_REFUNDED: 'Partially refunded',
};
