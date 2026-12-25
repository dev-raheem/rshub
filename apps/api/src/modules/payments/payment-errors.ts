/**
 * Error codes specific to checkout, orders, payments, refunds and returns (in addition to the shared
 * ones in common/errors/app-exception.ts). Clients branch on these `code` values.
 */
export const OrderErrorCode = {
  /** Idempotency-Key header missing or not 8–100 visible ASCII characters */
  IDEMPOTENCY_KEY_INVALID: 'IDEMPOTENCY_KEY_INVALID',
  /** the cart lines were consumed or removed by a concurrent request while the order was being placed */
  CART_CHANGED: 'CART_CHANGED',
  /** Razorpay disabled by the admin setting `payment.razorpayEnabled` */
  PAYMENT_METHOD_UNAVAILABLE: 'PAYMENT_METHOD_UNAVAILABLE',
  /** the order cannot be paid (already paid, cancelled or COD) */
  ORDER_NOT_PAYABLE: 'ORDER_NOT_PAYABLE',
  /** the unpaid order passed its payment deadline */
  ORDER_EXPIRED: 'ORDER_EXPIRED',
  /** Razorpay returned an error or did not answer in time */
  PAYMENT_GATEWAY_ERROR: 'PAYMENT_GATEWAY_ERROR',
  /** a Razorpay payment id that is already attached to another order */
  PAYMENT_ALREADY_USED: 'PAYMENT_ALREADY_USED',
  /** webhook signature header missing or wrong */
  INVALID_SIGNATURE: 'INVALID_SIGNATURE',
  /** refund amount above what can still be refunded */
  REFUND_LIMIT_EXCEEDED: 'REFUND_LIMIT_EXCEEDED',
  /** refund not possible in the current state (no captured payment, wrong method or status) */
  REFUND_NOT_ALLOWED: 'REFUND_NOT_ALLOWED',
  /** an open return request already exists for the item */
  RETURN_EXISTS: 'RETURN_EXISTS',
  /** the return request is not in a state that allows this action */
  RETURN_INVALID_STATE: 'RETURN_INVALID_STATE',
} as const;
