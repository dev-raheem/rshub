/**
 * Response shapes of the seller-facing API (`/seller/*`, `/uploads/*`, `/ai/product-content`).
 *
 * Shapes that are not in `@rshub/shared` mirror the backend DTOs exactly:
 *  - sellers:      apps/api/src/modules/sellers/{seller-dto,kyc,seller-analytics.service}.ts
 *  - catalog:      apps/api/src/modules/catalog/catalog.dto.ts
 *  - fulfilment:   apps/api/src/modules/fulfilment/fulfilment.dto.ts
 *  - returns:      apps/api/src/modules/returns/return-view.ts
 *  - commissions:  apps/api/src/modules/commissions/commission-dto.ts
 *  - payouts:      apps/api/src/modules/payouts/payout-dto.ts
 *  - coupons:      apps/api/src/modules/coupons/coupon-dto.ts (docs/api/cart-wishlist-coupons.md)
 */
import type {
  ISODate,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  ProductStatus,
  ReturnReason,
  ReturnStatus,
  SellerStatus,
  SpecGroup,
  TrackingEventView,
} from '@rshub/shared';

export type { SellerStatus, ProductStatus, OrderStatus, ReturnStatus };

// ── onboarding / profile ─────────────────────────────────────────────────────
export type BusinessType = 'INDIVIDUAL' | 'PROPRIETORSHIP' | 'PARTNERSHIP' | 'LLP' | 'PRIVATE_LIMITED' | 'PUBLIC_LIMITED';
export type KycDocType = 'PAN' | 'GSTIN_CERT' | 'CANCELLED_CHEQUE' | 'ADDRESS_PROOF' | 'OTHER';
export type DocStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface SellerDocumentView {
  id: string;
  type: KycDocType;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  status: DocStatus;
  reviewNote: string | null;
  reviewedAt: ISODate | null;
  uploadedAt: ISODate;
}

export type ChecklistKey = 'PROFILE_COMPLETE' | 'PAN_DOC' | 'BANK_PROOF' | 'GSTIN_CERT' | 'SUBMITTED' | 'APPROVED';

export interface ChecklistItem {
  key: ChecklistKey;
  label: string;
  done: boolean;
  /** for document items: best document status for that type */
  documentStatus?: DocStatus | 'MISSING';
}

export interface OnboardingChecklist {
  items: ChecklistItem[];
  /** true when POST /seller/submit is allowed now */
  canSubmit: boolean;
  /** mandatory document types still missing (or only rejected) */
  missingDocuments: KycDocType[];
}

export interface PickupAddressView {
  line1: string;
  line2: string | null;
  city: string;
  /** two-letter state code */
  state: string;
  pincode: string;
}

export interface MaskedBankView {
  accountHolder: string;
  accountNumberMasked: string;
  ifsc: string;
  bankName: string;
}

/** GET /seller/me, POST /seller/register, PATCH /seller/profile, PATCH /seller/bank, POST /seller/submit */
export interface SellerAccount {
  id: string;
  userId: string;
  storeName: string;
  slug: string;
  legalName: string;
  businessType: BusinessType;
  gstin: string | null;
  /** PAN is only ever returned masked */
  panMasked: string;
  email: string;
  phone: string;
  description: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  supportEmail: string | null;
  supportPhone: string | null;
  returnPolicy: string | null;
  pickupAddress: PickupAddressView;
  /** account number is only ever returned masked */
  bank: MaskedBankView;
  status: SellerStatus;
  /** latest rejection or suspension reason (null once approved/reinstated) */
  rejectionReason: string | null;
  approvedAt: ISODate | null;
  suspendedAt: ISODate | null;
  ratingAvg: number | null;
  createdAt: ISODate;
  updatedAt: ISODate;
  documents: SellerDocumentView[];
  checklist: OnboardingChecklist;
}

// ── uploads ──────────────────────────────────────────────────────────────────
/** POST /uploads/images?purpose=… */
export interface UploadedImage {
  key: string;
  url: string;
  width: number;
  height: number;
}

/** POST /uploads/kyc (private storage) */
export interface UploadedPrivateFile {
  key: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

// ── catalog ──────────────────────────────────────────────────────────────────
export interface ManagedVariantView {
  id: string;
  sku: string;
  title: string | null;
  color: string | null;
  colorHex: string | null;
  size: string | null;
  attributes: Record<string, string>;
  pricePaise: number;
  mrpPaise: number;
  weightGrams: number;
  isDefault: boolean;
  isActive: boolean;
  position: number;
  stock: number;
  lowStockThreshold: number;
  isLowStock: boolean;
}

export interface ManagedImageView {
  id: string;
  url: string;
  alt: string | null;
  position: number;
  variantId: string | null;
  variantSku: string | null;
}

export interface ManagedProductListItem {
  id: string;
  title: string;
  slug: string;
  status: ProductStatus;
  rejectionReason: string | null;
  isFeatured: boolean;
  category: { id: string; name: string; slug: string };
  brand: { id: string; name: string; slug: string } | null;
  imageUrl: string | null;
  minPricePaise: number;
  mrpPaise: number;
  discountPercent: number;
  totalStock: number;
  soldCount: number;
  viewCount: number;
  ratingAvg: number;
  ratingCount: number;
  publishedAt: ISODate | null;
  createdAt: ISODate;
  updatedAt: ISODate;
  variants: ManagedVariantView[];
}

export interface ManagedProductDetail extends ManagedProductListItem {
  description: string;
  highlights: string[];
  specifications: SpecGroup[];
  hsnCode: string;
  gstRateBps: number;
  countryOfOrigin: string;
  manufacturerDetails: string | null;
  warranty: string | null;
  isCodAvailable: boolean;
  isReturnable: boolean;
  returnWindowDays: number;
  tags: string[];
  searchKeywords: string[];
  metaTitle: string | null;
  metaDescription: string | null;
  images: ManagedImageView[];
}

export interface InventoryItemView {
  variantId: string;
  sku: string;
  variantTitle: string | null;
  color: string | null;
  size: string | null;
  isActive: boolean;
  pricePaise: number;
  mrpPaise: number;
  stock: number;
  lowStockThreshold: number;
  isLowStock: boolean;
  product: { id: string; title: string; slug: string; status: ProductStatus; imageUrl: string | null };
}

export type InventoryReason = 'INITIAL' | 'RESTOCK' | 'ADJUSTMENT' | 'ORDER' | 'ORDER_CANCELLED' | 'ORDER_EXPIRED' | 'RETURN';

export interface InventoryLogView {
  id: string;
  variantId: string;
  sku: string;
  delta: number;
  stockAfter: number;
  reason: InventoryReason;
  referenceId: string | null;
  note: string | null;
  createdAt: ISODate;
}

/** PATCH /seller/variants/:id/stock */
export interface StockAdjustResult {
  variantId: string;
  stock: number;
  totalStock: number;
}

// ── fulfilment ───────────────────────────────────────────────────────────────
export type ShippingProviderKind = 'MANUAL' | 'SHIPROCKET';

export type SellerAction = 'accept' | 'pack' | 'ship' | 'mark_out_for_delivery' | 'mark_delivered' | 'cancel' | 'label' | 'invoice';

export interface ShippingAddressView {
  name: string;
  phone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  stateName: string;
  pincode: string;
}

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
  itemCount: number;
  itemsTotalPaise: number;
  couponDiscountPaise: number;
  netPaise: number;
  taxPaise: number;
}

/** GET /seller/orders row (one row per package = the seller's shipment of an order). */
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
  /** still CONFIRMED more than 24h after confirmation */
  slaBreached: boolean;
  /** accept-by deadline for CONFIRMED packages, else null */
  acceptBy: ISODate | null;
  placedAt: ISODate;
  createdAt: ISODate;
}

/** GET /seller/orders/:shipmentId (also returned by every order action) */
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
  counts: Partial<Record<OrderStatus, number>>;
  /** all packages visible to the seller (confirmed or later) */
  total: number;
  /** CONFIRMED packages past the 24h accept SLA */
  slaBreached: number;
}

// ── returns ──────────────────────────────────────────────────────────────────
/** GET /seller/returns row and every seller return action response. */
export interface SellerReturn {
  id: string;
  orderId: string;
  orderNumber: string;
  orderItemId: string;
  productTitle: string;
  imageUrl: string | null;
  quantity: number;
  reason: ReturnReason;
  comment: string | null;
  status: ReturnStatus;
  refundAmountPaise: number;
  createdAt: ISODate;
  updatedAt: ISODate;
  variantTitle: string | null;
  sku: string;
  images: string[];
  paymentMethod: PaymentMethod;
  customer: { id: string; name: string };
  itemStatus: string;
  pickupAwb: string | null;
  resolutionNote: string | null;
  approvedAt: ISODate | null;
  receivedAt: ISODate | null;
  refund: { id: string; amountPaise: number; status: 'PENDING' | 'PROCESSED' | 'FAILED'; method: 'RAZORPAY' | 'MANUAL'; processedAt: ISODate | null } | null;
}

// ── commissions / payouts ────────────────────────────────────────────────────
export type CommissionStatus = 'PENDING' | 'ELIGIBLE' | 'IN_PAYOUT' | 'PAID' | 'REVERSED';

/** One settlement line = the commission snapshot of one order item. */
export interface CommissionLineView {
  id: string;
  orderItemId: string;
  orderId: string;
  orderNumber: string;
  itemTitle: string;
  variantTitle: string | null;
  sku: string;
  quantity: number;
  itemStatus: OrderStatus;
  rateBps: number;
  grossPaise: number;
  commissionPaise: number;
  fixedFeePaise: number;
  gstOnFeesPaise: number;
  tcsPaise: number;
  tdsPaise: number;
  netPayablePaise: number;
  status: CommissionStatus;
  /** when the line becomes payable (delivery + return window); null until delivered */
  eligibleAt: ISODate | null;
  deliveredAt: ISODate | null;
  payoutId: string | null;
  payoutReference: string | null;
  createdAt: ISODate;
}

export interface CommissionTotals {
  count: number;
  grossPaise: number;
  commissionPaise: number;
  fixedFeePaise: number;
  gstOnFeesPaise: number;
  tcsPaise: number;
  tdsPaise: number;
  netPayablePaise: number;
}

/** GET /seller/commission-report (JSON). Totals exclude REVERSED lines. */
export interface SellerCommissionReport {
  from: string;
  to: string;
  totals: CommissionTotals;
  reversed: { count: number; grossPaise: number };
  byStatus: { status: CommissionStatus; count: number; grossPaise: number; netPayablePaise: number }[];
}

export type PayoutStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'PAID' | 'CANCELLED';

/** GET /seller/payouts row */
export interface SellerPayout {
  id: string;
  reference: string;
  /** earliest / latest order confirmation date of the included lines */
  periodStart: ISODate;
  periodEnd: ISODate;
  grossPaise: number;
  commissionPaise: number;
  /** fixed fees + GST on commission and fees */
  feesPaise: number;
  /** TCS + TDS withheld */
  taxesPaise: number;
  netPaise: number;
  itemCount: number;
  status: PayoutStatus;
  approvedAt: ISODate | null;
  paidAt: ISODate | null;
  utrReference: string | null;
  notes: string | null;
  createdAt: ISODate;
  updatedAt: ISODate;
}

/** GET /seller/payouts/:id */
export interface SellerPayoutDetail extends SellerPayout {
  bank: MaskedBankView;
  lines: CommissionLineView[];
}

// ── coupons ──────────────────────────────────────────────────────────────────
export type CouponType = 'PERCENT' | 'FLAT' | 'FREE_SHIPPING';
export type CouponStatus = 'ACTIVE' | 'UPCOMING' | 'EXPIRED' | 'INACTIVE' | 'EXHAUSTED';
export type CouponStatusFilter = 'active' | 'upcoming' | 'expired' | 'inactive' | 'exhausted';

export interface CouponView {
  id: string;
  code: string;
  description: string | null;
  type: CouponType;
  /** bps for PERCENT, paise for FLAT, 0 for FREE_SHIPPING */
  value: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  startsAt: ISODate | null;
  endsAt: ISODate | null;
  /** null = unlimited */
  usageLimit: number | null;
  usagePerUser: number;
  usedCount: number;
  redemptionCount: number;
  firstOrderOnly: boolean;
  categoryIds: string[];
  isActive: boolean;
  status: CouponStatus;
  label: string;
  createdAt: ISODate;
  updatedAt: ISODate;
}

/** GET /seller/coupons/:id */
export interface SellerCouponDetail extends CouponView {
  totalDiscountPaise: number;
}

// ── dashboard / analytics (apps/api/src/modules/sellers/seller-analytics.service.ts) ──
export interface AmountCount {
  count: number;
  amountPaise: number;
}

/** GET /seller/dashboard */
export interface SellerDashboard {
  generatedAt: ISODate;
  /** IST calendar date the "today" figures refer to */
  today: string;
  ordersToday: number;
  pendingShipments: number;
  revenue: { todayPaise: number; last7DaysPaise: number; last30DaysPaise: number };
  activeProducts: number;
  lowStockVariants: number;
  outOfStockVariants: number;
  rating: { average: number | null; count: number };
  openReturns: number;
  payouts: { pending: AmountCount; eligible: AmountCount; inPayout: AmountCount; paid: AmountCount };
}

export interface SalesPoint {
  date: string;
  revenuePaise: number;
  orders: number;
  units: number;
}

/** GET /seller/analytics?from&to */
export interface SellerAnalytics {
  from: string;
  to: string;
  totals: { revenuePaise: number; orders: number; units: number; averageOrderValuePaise: number };
  series: SalesPoint[];
  topProducts: { productId: string; title: string; slug: string; imageUrl: string | null; revenuePaise: number; units: number; orders: number }[];
  ordersByStatus: { status: OrderStatus; orders: number; items: number }[];
  returns: { returnedItems: number; deliveredItems: number; rateBps: number };
  cancellations: { cancelledItems: number; totalItems: number; rateBps: number };
}
