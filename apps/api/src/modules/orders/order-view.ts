import {
  isCustomerCancellable,
  type OrderDetail,
  type OrderItemView,
  type OrderStatus,
  type OrderSummary,
  type PaymentMethod,
  type PaymentStatus,
  type RefundView,
  type ReturnReason,
  type ReturnStatus,
  type ShipmentView,
} from '@rshub/shared';
import type { Prisma } from '../../generated/prisma/client.js';

/** Prisma include that loads everything OrderDetail needs in one query. */
export const orderDetailInclude = {
  items: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    include: {
      product: { select: { slug: true } },
      seller: { select: { storeName: true } },
      returnRequests: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, status: true, reason: true } },
    },
  },
  shipments: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    include: {
      seller: { select: { storeName: true } },
      items: { select: { id: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
      events: { orderBy: [{ occurredAt: 'asc' }, { createdAt: 'asc' }] },
      invoice: { select: { id: true } },
    },
  },
  refunds: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
} satisfies Prisma.OrderInclude;

export type OrderDetailRow = Prisma.OrderGetPayload<{ include: typeof orderDetailInclude }>;

export const orderSummarySelect = {
  id: true,
  orderNumber: true,
  status: true,
  paymentMethod: true,
  paymentStatus: true,
  totalPaise: true,
  placedAt: true,
  deliveredAt: true,
  items: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { title: true, imageUrl: true, quantity: true },
  },
} satisfies Prisma.OrderSelect;

export type OrderSummaryRow = Prisma.OrderGetPayload<{ select: typeof orderSummarySelect }>;

export interface ShippingAddressSnapshot {
  name: string;
  phone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  pincode: string;
  type: 'HOME' | 'WORK' | 'OTHER';
}

/** Address snapshot stored on Order.shippingAddress (immutable after placement). */
export function toAddressSnapshot(a: ShippingAddressSnapshot & Record<string, unknown>): ShippingAddressSnapshot & { country: string } {
  return {
    name: a.name,
    phone: a.phone,
    line1: a.line1,
    line2: a.line2 ?? null,
    landmark: a.landmark ?? null,
    city: a.city,
    state: a.state,
    pincode: a.pincode,
    type: a.type,
    country: typeof a.country === 'string' ? a.country : 'IN',
  };
}

export function readAddressSnapshot(json: unknown): ShippingAddressSnapshot {
  const a = (json ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const opt = (v: unknown) => (typeof v === 'string' && v.length > 0 ? v : null);
  const type = a.type === 'WORK' || a.type === 'OTHER' ? a.type : 'HOME';
  return {
    name: str(a.name),
    phone: str(a.phone),
    line1: str(a.line1),
    line2: opt(a.line2),
    landmark: opt(a.landmark),
    city: str(a.city),
    state: str(a.state),
    pincode: str(a.pincode),
    type,
  };
}

/** A prepaid order whose payment has not been captured yet. */
export function isUnpaidOnline(order: { paymentMethod: string; status: string }): boolean {
  return order.paymentMethod === 'RAZORPAY' && (order.status === 'PENDING_PAYMENT' || order.status === 'PAYMENT_FAILED');
}

export interface OrderViewContext {
  /** product ids the customer has already reviewed */
  reviewedProductIds: ReadonlySet<string>;
  now?: Date;
}

export function toOrderItemView(
  item: OrderDetailRow['items'][number],
  order: { paymentMethod: string; status: string },
  ctx: OrderViewContext,
): OrderItemView {
  const now = ctx.now ?? new Date();
  const status = item.status as OrderStatus;
  const rr = item.returnRequests[0] ?? null;
  const windowOpen = !!item.returnWindowEndsAt && now.getTime() <= item.returnWindowEndsAt.getTime();
  return {
    id: item.id,
    productId: item.productId,
    slug: item.product.slug,
    title: item.title,
    variantTitle: item.variantTitle,
    imageUrl: item.imageUrl,
    sku: item.sku,
    sellerName: item.seller.storeName,
    quantity: item.quantity,
    unitPricePaise: item.unitPricePaise,
    unitMrpPaise: item.unitMrpPaise,
    lineTotalPaise: item.lineTotalPaise,
    couponDiscountPaise: item.couponDiscountPaise,
    status,
    // unpaid online orders can only be cancelled as a whole (order-level canCancel)
    canCancel: isCustomerCancellable(status) && !isUnpaidOnline(order),
    canReturn: status === 'DELIVERED' && item.isReturnable && windowOpen,
    returnWindowEndsAt: item.returnWindowEndsAt?.toISOString() ?? null,
    canReview: status === 'DELIVERED' && !ctx.reviewedProductIds.has(item.productId),
    returnRequest: rr ? { id: rr.id, status: rr.status as ReturnStatus, reason: rr.reason as ReturnReason } : null,
  };
}

export function toShipmentView(s: OrderDetailRow['shipments'][number]): ShipmentView {
  return {
    id: s.id,
    sellerName: s.seller.storeName,
    status: s.status as OrderStatus,
    courierName: s.courierName,
    awbCode: s.awbCode,
    trackingUrl: s.trackingUrl,
    expectedDeliveryAt: s.expectedDeliveryAt?.toISOString() ?? null,
    shippedAt: s.shippedAt?.toISOString() ?? null,
    deliveredAt: s.deliveredAt?.toISOString() ?? null,
    itemIds: s.items.map((i) => i.id),
    events: s.events.map((e) => ({
      status: (e.status as OrderStatus | null) ?? null,
      description: e.description,
      location: e.location,
      occurredAt: e.occurredAt.toISOString(),
    })),
    invoiceAvailable: !!s.invoice,
  };
}

export function toRefundView(r: { id: string; amountPaise: number; status: string; reason: string | null; createdAt: Date; processedAt: Date | null }): RefundView {
  return {
    id: r.id,
    amountPaise: r.amountPaise,
    status: r.status as RefundView['status'],
    reason: r.reason,
    createdAt: r.createdAt.toISOString(),
    processedAt: r.processedAt?.toISOString() ?? null,
  };
}

export function toOrderDetail(order: OrderDetailRow, ctx: OrderViewContext): OrderDetail {
  const status = order.status as OrderStatus;
  const items = order.items.map((i) => toOrderItemView(i, order, ctx));
  const unpaid = status === 'PENDING_PAYMENT' || status === 'PAYMENT_FAILED';
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status,
    paymentMethod: order.paymentMethod as PaymentMethod,
    paymentStatus: order.paymentStatus as PaymentStatus,
    placedAt: order.placedAt.toISOString(),
    expiresAt: unpaid && order.expiresAt ? order.expiresAt.toISOString() : null,
    shippingAddress: readAddressSnapshot(order.shippingAddress),
    items,
    shipments: order.shipments.map(toShipmentView),
    refunds: order.refunds.map(toRefundView),
    summary: {
      itemsMrpPaise: order.itemsMrpPaise,
      itemsTotalPaise: order.itemsTotalPaise,
      productDiscountPaise: order.productDiscountPaise,
      couponDiscountPaise: order.couponDiscountPaise,
      couponCode: order.couponCode,
      shippingPaise: order.shippingPaise,
      codFeePaise: order.codFeePaise,
      taxIncludedPaise: order.taxIncludedPaise,
      totalPaise: order.totalPaise,
    },
    canCancel: order.items.some((i) => isCustomerCancellable(i.status as OrderStatus)),
    cancelReason: order.cancelReason,
  };
}

export function toOrderSummary(o: OrderSummaryRow): OrderSummary {
  return {
    id: o.id,
    orderNumber: o.orderNumber,
    status: o.status as OrderStatus,
    paymentMethod: o.paymentMethod as PaymentMethod,
    paymentStatus: o.paymentStatus as PaymentStatus,
    totalPaise: o.totalPaise,
    itemCount: o.items.reduce((s, i) => s + i.quantity, 0),
    lineCount: o.items.length,
    previewItems: o.items.slice(0, 3).map((i) => ({ title: i.title, imageUrl: i.imageUrl })),
    placedAt: o.placedAt.toISOString(),
    deliveredAt: o.deliveredAt?.toISOString() ?? null,
  };
}
