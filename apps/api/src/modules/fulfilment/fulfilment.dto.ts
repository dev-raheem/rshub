import type { ISODate, OrderStatus, PaymentMethod, PaymentStatus, TrackingEventView } from '@rshub/shared';

/** Error codes specific to fulfilment (in addition to the shared ErrorCode catalogue). */
export const FulfilmentError = {
  /** status updates for courier-integrated (Shiprocket) shipments come from the courier */
  PROVIDER_MANAGED: 'PROVIDER_MANAGED',
  /** the AWB number is already attached to another shipment */
  AWB_IN_USE: 'AWB_IN_USE',
  /** the shipping provider (Shiprocket) rejected the request or could not be reached */
  SHIPPING_PROVIDER_ERROR: 'SHIPPING_PROVIDER_ERROR',
  /** another request is already shipping this package */
  SHIPMENT_BUSY: 'SHIPMENT_BUSY',
  /** no label/packing slip is available in this state */
  LABEL_UNAVAILABLE: 'LABEL_UNAVAILABLE',
} as const;

export type ShippingProviderKind = 'MANUAL' | 'SHIPROCKET';

export interface ShippingAddressView {
  name: string;
  phone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  /** two-letter state code */
  state: string;
  stateName: string;
  pincode: string;
}

export type SellerAction =
  | 'accept'
  | 'pack'
  | 'ship'
  | 'mark_out_for_delivery'
  | 'mark_delivered'
  | 'cancel'
  | 'label'
  | 'invoice';

export interface SellerOrderItemView {
  id: string;
  productId: string;
  title: string;
  variantTitle: string | null;
  imageUrl: string | null;
  sku: string;
  hsnCode: string;
  quantity: number;
  unitPricePaise: number;
  lineTotalPaise: number;
  couponDiscountPaise: number;
  netPaise: number;
  taxPaise: number;
  gstRateBps: number;
  status: OrderStatus;
}

export interface SellerOrderTotals {
  /** units across counted items */
  itemCount: number;
  itemsTotalPaise: number;
  couponDiscountPaise: number;
  /** what the buyer pays for these items (tax inclusive) */
  netPaise: number;
  taxPaise: number;
}

/** GET /seller/orders list row (one row per shipment = the seller's package of an order). */
export interface SellerOrderSummary {
  shipmentId: string;
  orderId: string;
  orderNumber: string;
  status: OrderStatus;
  provider: ShippingProviderKind;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  buyer: { name: string; city: string; state: string; pincode: string };
  items: SellerOrderItemView[];
  totals: SellerOrderTotals;
  courierName: string | null;
  awbCode: string | null;
  trackingUrl: string | null;
  /** true when the package is still CONFIRMED more than 24h after confirmation */
  slaBreached: boolean;
  /** accept-by deadline for CONFIRMED packages (confirmation + 24h), else null */
  acceptBy: ISODate | null;
  placedAt: ISODate;
  createdAt: ISODate;
}

/** GET /seller/orders/:shipmentId */
export interface SellerOrderDetail extends SellerOrderSummary {
  shippingAddress: ShippingAddressView;
  weightGrams: number | null;
  labelUrl: string | null;
  expectedDeliveryAt: ISODate | null;
  packedAt: ISODate | null;
  shippedAt: ISODate | null;
  deliveredAt: ISODate | null;
  cancelledAt: ISODate | null;
  /** amount the courier must collect for COD packages (0 for prepaid) */
  codAmountPaise: number;
  events: TrackingEventView[];
  invoice: { id: string; invoiceNumber: string; issuedAt: ISODate } | null;
  allowedActions: SellerAction[];
}

export interface SellerOrderCounts {
  counts: Record<OrderStatus, number>;
  /** all packages visible to the seller (confirmed or later) */
  total: number;
  /** CONFIRMED packages past the 24h accept SLA */
  slaBreached: number;
}

export interface AdminOrderRow {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  customer: { id: string; name: string; email: string | null; phone: string | null };
  totalPaise: number;
  itemCount: number;
  shipmentCount: number;
  sellerCount: number;
  placedAt: ISODate;
  deliveredAt: ISODate | null;
}

export interface AdminTrackingEventView extends TrackingEventView {
  id: string;
  source: 'SYSTEM' | 'SELLER' | 'ADMIN' | 'COURIER';
}

export interface AdminOrderItemView {
  id: string;
  shipmentId: string | null;
  productId: string;
  variantId: string;
  seller: { id: string; storeName: string };
  title: string;
  variantTitle: string | null;
  imageUrl: string | null;
  sku: string;
  hsnCode: string;
  quantity: number;
  unitPricePaise: number;
  unitMrpPaise: number;
  lineTotalPaise: number;
  couponDiscountPaise: number;
  netPaise: number;
  taxablePaise: number;
  gstRateBps: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  status: OrderStatus;
  canCancel: boolean;
  cancelledAt: ISODate | null;
  cancelReason: string | null;
  deliveredAt: ISODate | null;
  returnWindowEndsAt: ISODate | null;
}

export interface AdminShipmentView {
  id: string;
  seller: { id: string; storeName: string };
  status: OrderStatus;
  provider: ShippingProviderKind;
  courierName: string | null;
  awbCode: string | null;
  trackingUrl: string | null;
  labelUrl: string | null;
  providerOrderId: string | null;
  providerShipmentId: string | null;
  weightGrams: number | null;
  expectedDeliveryAt: ISODate | null;
  packedAt: ISODate | null;
  shippedAt: ISODate | null;
  deliveredAt: ISODate | null;
  cancelledAt: ISODate | null;
  createdAt: ISODate;
  itemIds: string[];
  events: AdminTrackingEventView[];
  invoice: { id: string; invoiceNumber: string; issuedAt: ISODate; totalPaise: number } | null;
}

export interface AdminOrderDetail {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  placedAt: ISODate;
  confirmedAt: ISODate | null;
  expiresAt: ISODate | null;
  cancelledAt: ISODate | null;
  cancelReason: string | null;
  deliveredAt: ISODate | null;
  notes: string | null;
  customer: { id: string; name: string; email: string | null; phone: string | null };
  shippingAddress: ShippingAddressView;
  summary: {
    itemsMrpPaise: number;
    itemsTotalPaise: number;
    productDiscountPaise: number;
    couponDiscountPaise: number;
    couponCode: string | null;
    shippingPaise: number;
    codFeePaise: number;
    taxIncludedPaise: number;
    totalPaise: number;
  };
  items: AdminOrderItemView[];
  shipments: AdminShipmentView[];
  payments: {
    id: string;
    provider: PaymentMethod;
    status: PaymentStatus;
    amountPaise: number;
    currency: string;
    providerOrderId: string | null;
    providerPaymentId: string | null;
    method: string | null;
    failureReason: string | null;
    capturedAt: ISODate | null;
    createdAt: ISODate;
  }[];
  refunds: {
    id: string;
    orderItemId: string | null;
    returnRequestId: string | null;
    amountPaise: number;
    status: 'PENDING' | 'PROCESSED' | 'FAILED';
    method: string;
    reason: string | null;
    providerRefundId: string | null;
    reference: string | null;
    processedAt: ISODate | null;
    createdAt: ISODate;
  }[];
  invoices: { id: string; invoiceNumber: string; shipmentId: string; sellerId: string; financialYear: string; issuedAt: ISODate; totalPaise: number }[];
  returnRequests: { id: string; orderItemId: string; status: string; reason: string; quantity: number; refundAmountPaise: number; createdAt: ISODate }[];
  auditTrail: {
    id: string;
    action: string;
    entityType: string;
    entityId: string | null;
    actor: { id: string; name: string } | null;
    before: unknown;
    after: unknown;
    createdAt: ISODate;
  }[];
}

export interface AdminShipmentRow {
  id: string;
  orderId: string;
  orderNumber: string;
  seller: { id: string; storeName: string };
  status: OrderStatus;
  provider: ShippingProviderKind;
  courierName: string | null;
  awbCode: string | null;
  trackingUrl: string | null;
  itemCount: number;
  expectedDeliveryAt: ISODate | null;
  shippedAt: ISODate | null;
  deliveredAt: ISODate | null;
  createdAt: ISODate;
  overdue: boolean;
  invoiceNumber: string | null;
}

/** GET /shipping/serviceability */
export interface ServiceabilityResponse {
  serviceable: boolean;
  etaDays: number | null;
  /** "Delivery by Sat, 28 Dec" (null when not serviceable) */
  deliveryEstimate: string | null;
  codAvailable: boolean;
}
