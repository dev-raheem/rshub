/**
 * Admin API response shapes. They mirror the NestJS DTOs in apps/api/src/modules/** (the web app
 * cannot import from the API package). Public/shared shapes come from @rshub/shared.
 * Money is always integer paise, rates integer basis points, dates ISO-8601 strings.
 */
import type {
  Address,
  BrandSummary,
  HomeSectionType,
  OrderStatus,
  OrderSummary,
  PaymentMethod,
  PaymentStatus,
  Permission,
  ProductStatus,
  ReturnReason,
  ReturnStatus,
  SellerStatus,
  SpecGroup,
  TrackingEventView,
} from '@rshub/shared';

export type ISODate = string;

// ── analytics ────────────────────────────────────────────────────────────────
export interface AnalyticsOverview {
  revenue: { totalPaise: number; todayPaise: number; monthPaise: number };
  orders: { total: number; today: number; pending: number };
  aovPaise: number;
  customers: number;
  sellers: { total: number; pending: number; approved: number; suspended: number };
  products: { active: number; pendingReview: number; outOfStock: number };
  refunds: { pendingCount: number; processedPaise: number };
}

export interface SalesPoint {
  date: string;
  revenuePaise: number;
  orders: number;
  units: number;
}

export interface SalesResponse {
  from: string;
  to: string;
  granularity: 'day' | 'month';
  series: SalesPoint[];
}

export interface RangeResponse<T> {
  from: string;
  to: string;
  items: T[];
}

export interface TopProductRow {
  productId: string;
  title: string;
  slug: string | null;
  imageUrl: string | null;
  sellerId: string | null;
  storeName: string | null;
  units: number;
  orders: number;
  revenuePaise: number;
}

export interface TopSellerRow {
  sellerId: string;
  storeName: string;
  slug: string;
  status: string;
  units: number;
  orders: number;
  revenuePaise: number;
}

export interface CategoryRevenueRow {
  categoryId: string;
  name: string;
  slug: string;
  units: number;
  orders: number;
  revenuePaise: number;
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
  seller: { id: string; storeName: string; slug: string; status: SellerStatus };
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
  seller: { id: string; storeName: string; slug: string };
}

export interface StockAdjustResult {
  variantId: string;
  stock: number;
  totalStock: number;
}

export interface AdminCategoryView {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  path: string;
  depth: number;
  description: string | null;
  imageUrl: string | null;
  gstRateBps: number;
  hsnCode: string | null;
  sortOrder: number;
  isActive: boolean;
  metaTitle: string | null;
  metaDescription: string | null;
  productCount: number;
  publicProductCount: number;
  childCount: number;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface AdminBrandView {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  description: string | null;
  isFeatured: boolean;
  isActive: boolean;
  productCount: number;
  createdAt: ISODate;
  updatedAt: ISODate;
}

/** public GET /categories node (pickers use the public tree so any staff role can read it) */
export interface PublicCategoryNode {
  id: string;
  name: string;
  slug: string;
  imageUrl: string | null;
  parentId: string | null;
  productCount?: number;
  children: PublicCategoryNode[];
}

export type { BrandSummary };

// ── orders / fulfilment ──────────────────────────────────────────────────────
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

export type ShippingProviderKind = 'MANUAL' | 'SHIPROCKET';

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

export interface AdminOrderRefund {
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
  refunds: AdminOrderRefund[];
  invoices: { id: string; invoiceNumber: string; shipmentId: string; sellerId: string; financialYear: string; issuedAt: ISODate; totalPaise: number }[];
  returnRequests: { id: string; orderItemId: string; status: string; reason: string; quantity: number; refundAmountPaise: number; createdAt: ISODate }[];
  auditTrail: AuditTrailEntry[];
}

export interface AuditTrailEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actor: { id: string; name: string } | null;
  before: unknown;
  after: unknown;
  createdAt: ISODate;
}

export interface AdminInvoiceRow {
  id: string;
  invoiceNumber: string;
  financialYear: string;
  issuedAt: ISODate;
  orderId: string;
  orderNumber: string;
  shipmentId: string;
  seller: { id: string; storeName: string; legalName: string; gstin: string | null };
  buyerName: string;
  placeOfSupply: string;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
}

// ── refunds / returns ────────────────────────────────────────────────────────
export interface AdminRefundView {
  id: string;
  orderId: string;
  orderNumber: string;
  customer: { id: string; name: string };
  paymentId: string | null;
  orderItemId: string | null;
  returnRequestId: string | null;
  amountPaise: number;
  status: 'PENDING' | 'PROCESSED' | 'FAILED';
  method: 'RAZORPAY' | 'MANUAL';
  providerRefundId: string | null;
  reason: string | null;
  failureReason: string | null;
  reference: string | null;
  initiatedById: string | null;
  createdAt: ISODate;
  updatedAt: ISODate;
  processedAt: ISODate | null;
}

/**
 * GET /admin/returns row. The shared ReturnRequestView plus optional admin extras — the returns admin
 * controller is still being built, so the extras are read defensively.
 */
export interface AdminReturnView {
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
  images?: string[];
  customer?: { id: string; name: string; email?: string | null } | null;
  seller?: { id: string; storeName: string } | null;
  awbCode?: string | null;
  rejectionReason?: string | null;
}

// ── coupons ──────────────────────────────────────────────────────────────────
export type CouponType = 'PERCENT' | 'FLAT' | 'FREE_SHIPPING';
export type CouponStatus = 'ACTIVE' | 'UPCOMING' | 'EXPIRED' | 'INACTIVE' | 'EXHAUSTED';

export interface CouponView {
  id: string;
  code: string;
  description: string | null;
  type: CouponType;
  value: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  startsAt: ISODate | null;
  endsAt: ISODate | null;
  usageLimit: number | null;
  usagePerUser: number;
  usedCount: number;
  redemptionCount: number;
  firstOrderOnly: boolean;
  categoryIds: string[];
  seller: { id: string; storeName: string } | null;
  isActive: boolean;
  status: CouponStatus;
  label: string;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface AdminCouponDetail extends CouponView {
  totalDiscountPaise: number;
  recentRedemptions: {
    id: string;
    orderId: string;
    orderNumber: string;
    user: { id: string; name: string; email: string | null };
    discountPaise: number;
    createdAt: ISODate;
  }[];
}

// ── customers ────────────────────────────────────────────────────────────────
export type AccountStatus = 'ACTIVE' | 'SUSPENDED' | 'DELETED';

export interface AdminCustomerListItem {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  avatarUrl: string | null;
  status: AccountStatus;
  emailVerified: boolean;
  phoneVerified: boolean;
  createdAt: ISODate;
  lastLoginAt: ISODate | null;
  orderCount: number;
  totalSpentPaise: number;
  lastOrderAt: ISODate | null;
}

export interface AdminCustomerDetail extends AdminCustomerListItem {
  roles: string[];
  marketingOptIn: boolean;
  personalizationEnabled: boolean;
  deletedAt: ISODate | null;
  seller: { id: string; storeName: string; slug: string; status: string } | null;
  addresses: Address[];
  recentOrders: OrderSummary[];
  counts: { tickets: number; openTickets: number; reviews: number };
}

export interface DataRequestView {
  id: string;
  type: 'EXPORT' | 'DELETE';
  status: 'PENDING' | 'COMPLETED' | 'REJECTED';
  note: string | null;
  createdAt: ISODate;
  completedAt: ISODate | null;
  user: { id: string; name: string; email: string | null; phone: string | null; status: string };
}

// ── sellers ──────────────────────────────────────────────────────────────────
export type BusinessType = 'INDIVIDUAL' | 'PROPRIETORSHIP' | 'PARTNERSHIP' | 'LLP' | 'PRIVATE_LIMITED' | 'PUBLIC_LIMITED';
export type KycDocType = 'PAN' | 'GSTIN_CERT' | 'CANCELLED_CHEQUE' | 'ADDRESS_PROOF' | 'OTHER';
export type DocStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface AdminSellerListItem {
  id: string;
  userId: string;
  storeName: string;
  slug: string;
  legalName: string;
  businessType: BusinessType;
  email: string;
  phone: string;
  gstin: string | null;
  status: SellerStatus;
  pickupCity: string;
  pickupState: string;
  productCount: number;
  activeProductCount: number;
  gmvPaise: number;
  ratingAvg: number | null;
  createdAt: ISODate;
  approvedAt: ISODate | null;
}

export interface AdminSellerDocumentView {
  id: string;
  type: KycDocType;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  status: DocStatus;
  reviewNote: string | null;
  reviewedAt: ISODate | null;
  uploadedAt: ISODate;
  reviewedById: string | null;
}

export interface OnboardingChecklist {
  items: { key: string; label: string; done: boolean; documentStatus?: DocStatus | 'MISSING' | null }[];
  canSubmit: boolean;
  missingDocuments: KycDocType[];
}

export interface AdminSellerDetail {
  id: string;
  userId: string;
  storeName: string;
  slug: string;
  legalName: string;
  businessType: BusinessType;
  gstin: string | null;
  panMasked: string;
  email: string;
  phone: string;
  description: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  supportEmail: string | null;
  supportPhone: string | null;
  returnPolicy: string | null;
  pickupAddress: { line1: string; line2: string | null; city: string; state: string; pincode: string };
  bank: { accountHolder: string; accountNumberMasked: string; ifsc: string; bankName: string };
  status: SellerStatus;
  rejectionReason: string | null;
  approvedAt: ISODate | null;
  suspendedAt: ISODate | null;
  ratingAvg: number | null;
  createdAt: ISODate;
  updatedAt: ISODate;
  approvedById: string | null;
  user: { id: string; name: string; email: string | null; phone: string | null; status: string };
  documents: AdminSellerDocumentView[];
  checklist: OnboardingChecklist;
  stats: {
    productCount: number;
    activeProductCount: number;
    orderCount: number;
    gmvPaise: number;
    openReturns: number;
    settlements: { status: string; count: number; netPayablePaise: number }[];
    payoutsPaidPaise: number;
  };
}

export interface SignedDocumentUrl {
  url: string;
  expiresAt: ISODate;
  fileName: string;
  mimeType: string;
}

// ── staff & roles ────────────────────────────────────────────────────────────
export interface RoleView {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: Permission[];
  userCount: number;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface StaffMemberView {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: AccountStatus;
  roles: { id: string; key: string; name: string; isSystem: boolean; isStaffRole: boolean }[];
  permissions: Permission[];
  invitePending: boolean;
  lastLoginAt: ISODate | null;
  createdAt: ISODate;
}

export interface InviteResult {
  staff: StaffMemberView;
  invited: boolean;
  emailSent: boolean;
}

// ── finance ──────────────────────────────────────────────────────────────────
export type CommissionScope = 'DEFAULT' | 'CATEGORY' | 'SELLER' | 'SELLER_CATEGORY';
export type CommissionStatus = 'PENDING' | 'ELIGIBLE' | 'IN_PAYOUT' | 'PAID' | 'REVERSED';

export interface CommissionRuleView {
  id: string;
  scope: CommissionScope;
  categoryId: string | null;
  categoryName: string | null;
  sellerId: string | null;
  sellerName: string | null;
  rateBps: number;
  fixedFeePaise: number;
  isActive: boolean;
  note: string | null;
  createdById: string | null;
  createdAt: ISODate;
  updatedAt: ISODate;
}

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
  sellerId: string;
  sellerName: string;
  rateBps: number;
  grossPaise: number;
  commissionPaise: number;
  fixedFeePaise: number;
  gstOnFeesPaise: number;
  tcsPaise: number;
  tdsPaise: number;
  netPayablePaise: number;
  status: CommissionStatus;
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

export interface PlatformCommissionSummary {
  from: string;
  to: string;
  totals: CommissionTotals;
  platformRevenuePaise: number;
  gstOnFeesPaise: number;
  tcsCollectedPaise: number;
  tdsCollectedPaise: number;
  reversed: { count: number; grossPaise: number };
  byStatus: { status: CommissionStatus; count: number; grossPaise: number; netPayablePaise: number }[];
  sellerCount: number;
}

export type PayoutStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'PAID' | 'CANCELLED';

export interface AdminPayoutView {
  id: string;
  reference: string;
  sellerId: string;
  sellerName: string;
  periodStart: ISODate;
  periodEnd: ISODate;
  grossPaise: number;
  commissionPaise: number;
  feesPaise: number;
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
  createdBy: { id: string; name: string } | null;
  approvedBy: { id: string; name: string } | null;
}

export interface AdminPayoutDetailView extends AdminPayoutView {
  bank: { accountHolder: string; accountNumberMasked: string; ifsc: string; bankName: string };
  sellerStatus: string;
  lines: CommissionLineView[];
}

export interface EligibleSellerSummary {
  sellerId: string;
  sellerName: string;
  sellerStatus: string;
  payable: boolean;
  count: number;
  grossPaise: number;
  commissionPaise: number;
  feesPaise: number;
  taxesPaise: number;
  netPaise: number;
  oldestEligibleAt: ISODate | null;
}

// ── cms ──────────────────────────────────────────────────────────────────────
export type BannerPlacement = 'HOME_HERO' | 'HOME_STRIP' | 'CATEGORY_TOP';

export interface AdminBannerView {
  id: string;
  title: string;
  subtitle: string | null;
  imageUrl: string;
  mobileImageUrl: string | null;
  linkUrl: string | null;
  ctaLabel: string | null;
  bgColor: string | null;
  placement: BannerPlacement;
  position: number;
  startsAt: ISODate | null;
  endsAt: ISODate | null;
  isActive: boolean;
  live: boolean;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface SectionConfig {
  limit?: number;
  viewAllUrl?: string;
  productIds?: string[];
  categoryIds?: string[];
  brandIds?: string[];
  categorySlug?: string;
  endsAt?: string;
}

export interface AdminHomeSectionView {
  id: string;
  type: HomeSectionType;
  title: string;
  subtitle: string | null;
  position: number;
  isActive: boolean;
  config: SectionConfig;
  startsAt: ISODate | null;
  endsAt: ISODate | null;
  live: boolean;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface NewsletterSubscriberView {
  id: string;
  email: string;
  source: string | null;
  subscribed: boolean;
  subscribedAt: ISODate;
  unsubscribedAt: ISODate | null;
}

// ── reviews ──────────────────────────────────────────────────────────────────
export type ReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface AdminReviewView {
  id: string;
  rating: number;
  title: string | null;
  body: string | null;
  images: string[];
  status: ReviewStatus;
  rejectionReason: string | null;
  helpfulCount: number;
  verifiedPurchase: boolean;
  orderItemId: string | null;
  createdAt: ISODate;
  updatedAt: ISODate;
  moderatedAt: ISODate | null;
  moderatedBy: { id: string; name: string } | null;
  product: { id: string; slug: string; title: string; sellerId: string; storeName: string };
  user: { id: string; name: string; email: string | null; status: string };
}

// ── support ──────────────────────────────────────────────────────────────────
export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';

export interface AdminSupportTicketSummary {
  id: string;
  subject: string;
  status: TicketStatus;
  priority: number;
  order: { id: string; orderNumber: string } | null;
  messageCount: number;
  lastMessage: { body: string; isStaff: boolean; createdAt: ISODate } | null;
  createdAt: ISODate;
  updatedAt: ISODate;
  customer: { id: string; name: string; email: string | null; phone: string | null; status: string };
  assignedTo: { id: string; name: string; email: string | null } | null;
  aiConversationId: string | null;
}

export interface AdminSupportTicketDetail extends Omit<AdminSupportTicketSummary, 'order'> {
  order: { id: string; orderNumber: string; status: string; paymentMethod: string; paymentStatus: string; totalPaise: number; placedAt: ISODate } | null;
  messages: {
    id: string;
    body: string;
    isStaff: boolean;
    authorName: string;
    author: { id: string; name: string; email: string | null } | null;
    createdAt: ISODate;
  }[];
}

// ── system ───────────────────────────────────────────────────────────────────
export interface AdminSettingView {
  key: string;
  value: unknown;
  defaultValue: unknown;
  isDefault: boolean;
  updatedAt: ISODate | null;
  updatedById: string | null;
}

export interface IntegrationView {
  configured: boolean;
  missingEnv: string[];
}

export interface AuditLogView {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
  createdAt: ISODate;
  actor: { id: string; name: string; email: string | null } | null;
}

// ── AI ───────────────────────────────────────────────────────────────────────
export type AiActionStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'EXPIRED' | 'FAILED';

export interface AiPendingActionView {
  id: string;
  conversationId: string;
  actionType: 'DEACTIVATE_PRODUCT' | 'ACTIVATE_PRODUCT' | 'TOGGLE_COUPON' | 'ADJUST_STOCK';
  summary: string;
  payload: Record<string, unknown>;
  requiredPermission: string;
  status: AiActionStatus;
  result: Record<string, unknown> | null;
  expiresAt: ISODate;
  decidedAt: ISODate | null;
  createdAt: ISODate;
}

// ── notifications ────────────────────────────────────────────────────────────
export type BroadcastAudience = 'ALL' | 'CUSTOMERS' | 'SELLERS' | 'MARKETING_OPT_IN';
