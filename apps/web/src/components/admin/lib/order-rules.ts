import { allowedNextStatuses, canTransition, type OrderStatus } from '@rshub/shared';

/** Statuses an admin may push a shipment to (POST /admin/shipments/:id/status `to` enum). */
export const ADMIN_SHIPMENT_TARGETS = ['PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'] as const satisfies readonly OrderStatus[];
export type AdminShipmentTarget = (typeof ADMIN_SHIPMENT_TARGETS)[number];

/** Legal next statuses for an admin override of a shipment in `status` (state machine + actor rules). */
export function adminShipmentTargets(status: OrderStatus): AdminShipmentTarget[] {
  return allowedNextStatuses(status).filter(
    (to): to is AdminShipmentTarget => (ADMIN_SHIPMENT_TARGETS as readonly string[]).includes(to) && canTransition(status, to, 'ADMIN'),
  );
}

/** Order-status groups used by the dashboard split (6 parts, read beside their figures). */
export const ORDER_STATUS_GROUPS: { key: string; label: string; statuses: readonly OrderStatus[] }[] = [
  { key: 'fulfil', label: 'To fulfil', statuses: ['CONFIRMED', 'PROCESSING', 'PACKED'] },
  { key: 'transit', label: 'In transit', statuses: ['SHIPPED', 'OUT_FOR_DELIVERY'] },
  { key: 'delivered', label: 'Delivered', statuses: ['DELIVERED'] },
  { key: 'returns', label: 'Returns & refunds', statuses: ['RETURN_REQUESTED', 'RETURN_APPROVED', 'RETURNED', 'REFUND_INITIATED', 'REFUNDED'] },
  { key: 'awaiting', label: 'Awaiting payment', statuses: ['PENDING_PAYMENT', 'PAYMENT_FAILED'] },
  { key: 'cancelled', label: 'Cancelled', statuses: ['CANCELLED'] },
];

export interface StatusGroupCount {
  key: string;
  label: string;
  count: number;
  /** 0..1 share of the total (0 when the total is 0) */
  share: number;
}

export function groupOrderStatuses(rows: readonly { status: string; count: number }[]): { total: number; groups: StatusGroupCount[] } {
  const byStatus = new Map(rows.map((r) => [r.status, r.count]));
  const total = rows.reduce((s, r) => s + r.count, 0);
  const groups = ORDER_STATUS_GROUPS.map((g) => {
    const count = g.statuses.reduce((s, st) => s + (byStatus.get(st) ?? 0), 0);
    return { key: g.key, label: g.label, count, share: total > 0 ? count / total : 0 };
  });
  return { total, groups };
}

/** Max refundable for a manual admin refund: captured payments minus refunds not FAILED (display hint only — the API enforces). */
export function refundableHintPaise(order: {
  paymentMethod: string;
  payments: readonly { status: string; amountPaise: number }[];
  refunds: readonly { status: string; amountPaise: number }[];
}): number {
  const captured = order.payments
    .filter((p) => p.status === 'CAPTURED' || p.status === 'PARTIALLY_REFUNDED' || p.status === 'REFUNDED')
    .reduce((s, p) => s + p.amountPaise, 0);
  const refunded = order.refunds.filter((r) => r.status !== 'FAILED').reduce((s, r) => s + r.amountPaise, 0);
  return Math.max(0, captured - refunded);
}
