import { stateName, type OrderStatus, type TrackingEventView } from '@rshub/shared';
import type { SellerAction, SellerOrderTotals, ShippingAddressView, ShippingProviderKind } from './fulfilment.dto.js';

export const ACCEPT_SLA_MS = 24 * 3_600_000;
/** Packages that are not yet dispatched this long after confirmation count as overdue for ops. */
export const DISPATCH_SLA_MS = 48 * 3_600_000;
/** Statuses sellers never see (order not yet paid/confirmed). */
export const SELLER_HIDDEN_STATUSES: OrderStatus[] = ['PENDING_PAYMENT', 'PAYMENT_FAILED'];
export const SELLER_CANCELLABLE: OrderStatus[] = ['CONFIRMED', 'PROCESSING', 'PACKED'];

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);

/** Parse the immutable order address snapshot (Order.shippingAddress JSON). */
export function parseShippingAddress(json: unknown, fallbackState = ''): ShippingAddressView {
  const a = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>;
  const state = str(a.state) || fallbackState;
  return {
    name: str(a.name),
    phone: str(a.phone),
    line1: str(a.line1),
    line2: strOrNull(a.line2),
    landmark: strOrNull(a.landmark),
    city: str(a.city),
    state,
    stateName: state ? stateName(state) : '',
    pincode: str(a.pincode),
  };
}

export interface ItemMoney {
  status: OrderStatus | string;
  quantity: number;
  lineTotalPaise: number;
  couponDiscountPaise: number;
  netPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
}

/** Totals over the package's active items (or over all items when the whole package is cancelled). */
export function sellerTotals(items: ItemMoney[]): SellerOrderTotals {
  const active = items.filter((i) => i.status !== 'CANCELLED');
  const counted = active.length > 0 ? active : items;
  return {
    itemCount: counted.reduce((s, i) => s + i.quantity, 0),
    itemsTotalPaise: counted.reduce((s, i) => s + i.lineTotalPaise, 0),
    couponDiscountPaise: counted.reduce((s, i) => s + i.couponDiscountPaise, 0),
    netPaise: counted.reduce((s, i) => s + i.netPaise, 0),
    taxPaise: counted.reduce((s, i) => s + i.cgstPaise + i.sgstPaise + i.igstPaise, 0),
  };
}

export function acceptDeadline(status: OrderStatus, confirmedAt: Date | null, placedAt: Date): Date | null {
  if (status !== 'CONFIRMED') return null;
  return new Date((confirmedAt ?? placedAt).getTime() + ACCEPT_SLA_MS);
}

export function isSlaBreached(status: OrderStatus, confirmedAt: Date | null, placedAt: Date, now = new Date()): boolean {
  const deadline = acceptDeadline(status, confirmedAt, placedAt);
  return !!deadline && now.getTime() > deadline.getTime();
}

/**
 * Overdue for ops: still CONFIRMED after 24h, not dispatched (PROCESSING/PACKED) 48h after confirmation,
 * or in transit past the expected delivery date.
 */
export function isShipmentOverdue(
  s: { status: OrderStatus; expectedDeliveryAt: Date | null },
  confirmedAt: Date | null,
  placedAt: Date,
  now = new Date(),
): boolean {
  const since = now.getTime() - (confirmedAt ?? placedAt).getTime();
  if (s.status === 'CONFIRMED') return since > ACCEPT_SLA_MS;
  if (s.status === 'PROCESSING' || s.status === 'PACKED') return since > DISPATCH_SLA_MS;
  if (s.status === 'SHIPPED' || s.status === 'OUT_FOR_DELIVERY') return !!s.expectedDeliveryAt && s.expectedDeliveryAt.getTime() < now.getTime();
  return false;
}

/**
 * Split the order-level charges (shipping + COD fee) across shipments in proportion to each shipment's
 * original item value; the rounding remainder goes to the first shipment. Sum of results == charges.
 */
export function allocateCharges(chargesPaise: number, shipments: { id: string; netPaise: number }[]): Map<string, number> {
  const out = new Map<string, number>();
  if (shipments.length === 0) return out;
  const total = shipments.reduce((s, x) => s + x.netPaise, 0);
  let allocated = 0;
  shipments.forEach((s, idx) => {
    if (idx === 0) return;
    const share = total > 0 ? Math.floor((chargesPaise * s.netPaise) / total) : 0;
    out.set(s.id, share);
    allocated += share;
  });
  out.set(shipments[0]!.id, chargesPaise - allocated);
  return out;
}

export function sellerAllowedActions(status: OrderStatus, provider: ShippingProviderKind, hasInvoice: boolean): SellerAction[] {
  const actions: SellerAction[] = [];
  switch (status) {
    case 'CONFIRMED':
      actions.push('accept', 'cancel');
      break;
    case 'PROCESSING':
      actions.push('pack', 'cancel', 'label');
      break;
    case 'PACKED':
      actions.push('ship', 'cancel', 'label');
      break;
    case 'SHIPPED':
      if (provider === 'MANUAL') actions.push('mark_out_for_delivery', 'mark_delivered');
      actions.push('label');
      break;
    case 'OUT_FOR_DELIVERY':
      if (provider === 'MANUAL') actions.push('mark_delivered');
      actions.push('label');
      break;
    default:
      break;
  }
  if (hasInvoice) actions.push('invoice');
  return actions;
}

export function toTrackingEventView(e: { status: string | null; description: string; location: string | null; occurredAt: Date }): TrackingEventView {
  return {
    status: (e.status as OrderStatus | null) ?? null,
    description: e.description,
    location: e.location,
    occurredAt: e.occurredAt.toISOString(),
  };
}

export const iso = (d: Date | null | undefined): string | null => (d ? d.toISOString() : null);

/** Strip +91 / non-digits for courier APIs that expect a 10-digit mobile number. */
export function tenDigitPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}
