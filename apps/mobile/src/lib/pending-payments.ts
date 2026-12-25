import type { PlaceOrderResponse } from '@rshub/shared';

/** In-memory hand-off of Razorpay order details from checkout to the payment screen. */
const pending = new Map<string, NonNullable<PlaceOrderResponse['payment']>>();

export const pendingPayments = {
  set: (orderId: string, payment: NonNullable<PlaceOrderResponse['payment']>) => pending.set(orderId, payment),
  take: (orderId: string) => {
    const p = pending.get(orderId);
    pending.delete(orderId);
    return p;
  },
};
