import { STATUS_LABELS, TRACKING_STEPS, trackingStepIndex, type OrderDetail, type OrderItemView, type OrderStatus, type ShipmentView, type TrackingEventView } from '@rshub/shared';

export type StepState = 'done' | 'current' | 'upcoming';

export interface TimelineStep {
  status: OrderStatus;
  label: string;
  state: StepState;
  /** when this step happened, from the tracking events (latest event with that status) */
  at: string | null;
}

/** Events oldest → newest (the API sends newest-last, but don't rely on it). */
export function sortEvents(events: readonly TrackingEventView[]): TrackingEventView[] {
  return [...events].sort((a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime());
}

/**
 * Happy-path tracking steps for a shipment. Cancelled shipments only show the steps that actually
 * happened; after-sales statuses (returns/refunds) show the full path as done.
 */
export function timelineSteps(shipment: Pick<ShipmentView, 'status' | 'events' | 'shippedAt' | 'deliveredAt'>): TimelineStep[] {
  const events = sortEvents(shipment.events);
  const atFor = (s: OrderStatus): string | null => {
    const hit = [...events].reverse().find((e) => e.status === s);
    if (hit) return hit.occurredAt;
    if (s === 'SHIPPED') return shipment.shippedAt;
    if (s === 'DELIVERED') return shipment.deliveredAt;
    return null;
  };
  const idx = trackingStepIndex(shipment.status);
  if (shipment.status === 'CANCELLED' || idx < 0) {
    // only the steps that were reached, judged by events
    const reached = TRACKING_STEPS.filter((s) => atFor(s) !== null);
    return reached.map((s) => ({ status: s, label: STATUS_LABELS[s], state: 'done' as const, at: atFor(s) }));
  }
  const delivered = shipment.status === 'DELIVERED' || idx === TRACKING_STEPS.length - 1;
  return TRACKING_STEPS.map((s, i) => ({
    status: s,
    label: STATUS_LABELS[s],
    state: i < idx || (delivered && i === idx) ? 'done' : i === idx ? 'current' : 'upcoming',
    at: i <= idx ? atFor(s) : null,
  }));
}

export function itemsForShipment(order: Pick<OrderDetail, 'items'>, shipment: Pick<ShipmentView, 'itemIds'>): OrderItemView[] {
  const ids = new Set(shipment.itemIds);
  return order.items.filter((i) => ids.has(i.id));
}

/** Items that no shipment claims (defensive: should be empty). */
export function unassignedItems(order: Pick<OrderDetail, 'items' | 'shipments'>): OrderItemView[] {
  const claimed = new Set(order.shipments.flatMap((s) => s.itemIds));
  return order.items.filter((i) => !claimed.has(i.id));
}

export function cancellableItems(order: Pick<OrderDetail, 'items'>): OrderItemView[] {
  return order.items.filter((i) => i.canCancel);
}

/** "Return window closes 12 Jan" / null */
export function returnWindowOpen(item: Pick<OrderItemView, 'canReturn' | 'returnWindowEndsAt'>, nowMs: number): boolean {
  if (!item.canReturn) return false;
  if (!item.returnWindowEndsAt) return true;
  return new Date(item.returnWindowEndsAt).getTime() > nowMs;
}

/** Same-origin invoice download URL (cookie-authenticated GET, served as a PDF attachment). */
export function invoiceHref(orderId: string, shipmentId: string): string {
  return `/api/v1/orders/${encodeURIComponent(orderId)}/shipments/${encodeURIComponent(shipmentId)}/invoice`;
}
