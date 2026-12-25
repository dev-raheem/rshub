/**
 * Order / shipment / order-item lifecycle state machine.
 * The same status enum is used at item, shipment (per-seller package) and order (aggregate) level.
 * Mirrors the Prisma `OrderStatus` enum — keep both in sync.
 */
export const ORDER_STATUSES = [
  'PENDING_PAYMENT',
  'PAYMENT_FAILED',
  'CONFIRMED',
  'PROCESSING',
  'PACKED',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
  'RETURN_REQUESTED',
  'RETURN_APPROVED',
  'RETURNED',
  'REFUND_INITIATED',
  'REFUNDED',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export type StatusActor = 'CUSTOMER' | 'SELLER' | 'ADMIN' | 'SYSTEM' | 'COURIER';

const T: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING_PAYMENT: ['CONFIRMED', 'PAYMENT_FAILED', 'CANCELLED'],
  PAYMENT_FAILED: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PROCESSING', 'CANCELLED'],
  PROCESSING: ['PACKED', 'CANCELLED'],
  PACKED: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['OUT_FOR_DELIVERY', 'DELIVERED'],
  OUT_FOR_DELIVERY: ['DELIVERED'],
  DELIVERED: ['RETURN_REQUESTED'],
  // Rejected return requests go back to DELIVERED.
  RETURN_REQUESTED: ['RETURN_APPROVED', 'DELIVERED'],
  RETURN_APPROVED: ['RETURNED'],
  RETURNED: ['REFUND_INITIATED'],
  // CANCELLED is terminal for the item/shipment; refunds of prepaid cancellations are tracked on
  // the Refund entity (PENDING → PROCESSED) and surfaced alongside the cancelled status.
  CANCELLED: [],
  REFUND_INITIATED: ['REFUNDED'],
  REFUNDED: [],
};

/** Which actors may perform a given target transition (in addition to the transition being legal). */
const ACTOR_RULES: Partial<Record<OrderStatus, readonly StatusActor[]>> = {
  CONFIRMED: ['SYSTEM', 'ADMIN'],
  PAYMENT_FAILED: ['SYSTEM'],
  PROCESSING: ['SELLER', 'ADMIN', 'SYSTEM'],
  PACKED: ['SELLER', 'ADMIN', 'SYSTEM'],
  SHIPPED: ['SELLER', 'ADMIN', 'SYSTEM', 'COURIER'],
  OUT_FOR_DELIVERY: ['ADMIN', 'SYSTEM', 'COURIER', 'SELLER'],
  DELIVERED: ['ADMIN', 'SYSTEM', 'COURIER', 'SELLER'],
  CANCELLED: ['CUSTOMER', 'SELLER', 'ADMIN', 'SYSTEM'],
  RETURN_REQUESTED: ['CUSTOMER', 'ADMIN'],
  RETURN_APPROVED: ['SELLER', 'ADMIN'],
  RETURNED: ['SELLER', 'ADMIN', 'SYSTEM', 'COURIER'],
  REFUND_INITIATED: ['ADMIN', 'SYSTEM'],
  REFUNDED: ['ADMIN', 'SYSTEM'],
};

export function allowedNextStatuses(from: OrderStatus): readonly OrderStatus[] {
  return T[from];
}

export function canTransition(from: OrderStatus, to: OrderStatus, actor?: StatusActor): boolean {
  if (!T[from].includes(to)) return false;
  // RETURN_REQUESTED → DELIVERED: a seller/admin rejecting the return, or the SYSTEM applying the
  // customer's own withdrawal of their request (customers never call this transition directly).
  if (from === 'RETURN_REQUESTED' && to === 'DELIVERED') {
    return !actor || actor === 'SELLER' || actor === 'ADMIN' || actor === 'SYSTEM';
  }
  if (!actor) return true;
  const allowed = ACTOR_RULES[to];
  return !allowed || allowed.includes(actor);
}

export class InvalidTransitionError extends Error {
  constructor(
    public readonly from: OrderStatus,
    public readonly to: OrderStatus,
    public readonly actor?: StatusActor,
  ) {
    super(`Cannot move from ${from} to ${to}${actor ? ` as ${actor}` : ''}`);
    this.name = 'InvalidTransitionError';
  }
}

export function assertTransition(from: OrderStatus, to: OrderStatus, actor?: StatusActor): void {
  if (!canTransition(from, to, actor)) throw new InvalidTransitionError(from, to, actor);
}

/** Customers may cancel until the package is shipped. */
export const CUSTOMER_CANCELLABLE: readonly OrderStatus[] = [
  'PENDING_PAYMENT',
  'PAYMENT_FAILED',
  'CONFIRMED',
  'PROCESSING',
  'PACKED',
];

export function isCustomerCancellable(status: OrderStatus): boolean {
  return CUSTOMER_CANCELLABLE.includes(status);
}

/** Forward progress rank used to derive an aggregate status. */
const RANK: Record<OrderStatus, number> = {
  PENDING_PAYMENT: 0,
  PAYMENT_FAILED: 0,
  CONFIRMED: 1,
  PROCESSING: 2,
  PACKED: 3,
  SHIPPED: 4,
  OUT_FOR_DELIVERY: 5,
  DELIVERED: 6,
  RETURN_REQUESTED: 7,
  RETURN_APPROVED: 8,
  RETURNED: 9,
  REFUND_INITIATED: 10,
  REFUNDED: 11,
  CANCELLED: 99,
};

/**
 * Derive the order-level status from its items' statuses.
 * - all cancelled → CANCELLED
 * - otherwise the least-progressed active item wins (an order is only "DELIVERED" when every
 *   active item is delivered), except that return/refund activity on any delivered item surfaces.
 */
export function deriveOrderStatus(itemStatuses: readonly OrderStatus[]): OrderStatus {
  if (itemStatuses.length === 0) return 'PENDING_PAYMENT';
  const active = itemStatuses.filter((s) => s !== 'CANCELLED');
  if (active.length === 0) return 'CANCELLED';
  if (active.every((s) => s === 'PENDING_PAYMENT')) return 'PENDING_PAYMENT';
  if (active.every((s) => s === 'PAYMENT_FAILED')) return 'PAYMENT_FAILED';

  const allPostDelivery = active.every((s) => RANK[s] >= RANK.DELIVERED);
  if (allPostDelivery) {
    // Surface the most advanced after-sales state (return/refund) if any item has one.
    const afterSales = active.filter((s) => RANK[s] > RANK.DELIVERED);
    if (afterSales.length === 0) return 'DELIVERED';
    if (afterSales.length === active.length) {
      // every active item is in after-sales: show least progressed of them
      return afterSales.reduce((a, b) => (RANK[a] <= RANK[b] ? a : b));
    }
    return afterSales.reduce((a, b) => (RANK[a] >= RANK[b] ? a : b));
  }
  return active
    .filter((s) => RANK[s] < RANK.DELIVERED || s === 'DELIVERED')
    .reduce((a, b) => (RANK[a] <= RANK[b] ? a : b));
}

export const STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING_PAYMENT: 'Awaiting payment',
  PAYMENT_FAILED: 'Payment failed',
  CONFIRMED: 'Order confirmed',
  PROCESSING: 'Processing',
  PACKED: 'Packed',
  SHIPPED: 'Shipped',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  RETURN_REQUESTED: 'Return requested',
  RETURN_APPROVED: 'Return approved',
  RETURNED: 'Returned',
  REFUND_INITIATED: 'Refund initiated',
  REFUNDED: 'Refunded',
};

/** The customer-facing happy-path tracking steps. */
export const TRACKING_STEPS: readonly OrderStatus[] = [
  'CONFIRMED',
  'PROCESSING',
  'PACKED',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

export function trackingStepIndex(status: OrderStatus): number {
  const idx = TRACKING_STEPS.indexOf(status);
  if (idx >= 0) return idx;
  return RANK[status] > RANK.DELIVERED && status !== 'CANCELLED' ? TRACKING_STEPS.length - 1 : -1;
}

export const RETURN_STATUSES = [
  'REQUESTED',
  'APPROVED',
  'REJECTED',
  'PICKED_UP',
  'RECEIVED',
  'REFUND_INITIATED',
  'REFUNDED',
  'CANCELLED',
] as const;
export type ReturnStatus = (typeof RETURN_STATUSES)[number];

export const RETURN_REASONS = [
  'DAMAGED',
  'DEFECTIVE',
  'WRONG_ITEM',
  'NOT_AS_DESCRIBED',
  'SIZE_FIT_ISSUE',
  'QUALITY_ISSUE',
  'NO_LONGER_NEEDED',
  'OTHER',
] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];

export const RETURN_REASON_LABELS: Record<ReturnReason, string> = {
  DAMAGED: 'Item arrived damaged',
  DEFECTIVE: 'Item is defective / not working',
  WRONG_ITEM: 'Received a different item',
  NOT_AS_DESCRIBED: 'Not as described',
  SIZE_FIT_ISSUE: 'Size or fit issue',
  QUALITY_ISSUE: 'Quality not as expected',
  NO_LONGER_NEEDED: 'No longer needed',
  OTHER: 'Other',
};
