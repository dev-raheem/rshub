/**
 * RSHUB REST API contract (response shapes). All money fields are integer paise.
 * Dates are ISO-8601 strings on the wire. The API returns these shapes; web & mobile consume them.
 */
import type { OrderStatus, ReturnReason, ReturnStatus } from './order-status.js';
import type { Permission } from './permissions.js';
import type { PriceSummary } from './pricing.js';

export type ISODate = string;

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/** Error body for every non-2xx response. */
export interface ApiErrorBody {
  statusCode: number;
  /** machine readable, e.g. VALIDATION_FAILED, UNAUTHENTICATED, FORBIDDEN, NOT_FOUND, OUT_OF_STOCK, PRICE_CHANGED */
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
}

// ── auth / users ─────────────────────────────────────────────────────────────
export interface SessionUser {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  avatarUrl: string | null;
  emailVerified: boolean;
  phoneVerified: boolean;
  roles: string[];
  permissions: Permission[];
  isAdmin: boolean;
  seller: { id: string; storeName: string; slug: string; status: SellerStatus } | null;
  personalizationEnabled: boolean;
  marketingOptIn: boolean;
  createdAt: ISODate;
}

/** POST /auth/login, /auth/register, /auth/otp/verify — web gets a cookie; mobile uses `token`. */
export interface AuthResponse {
  user: SessionUser;
  /** opaque session token — only returned when the client sends `X-Client: mobile` */
  token?: string;
  expiresAt: ISODate;
}

export interface SessionInfo {
  id: string;
  current: boolean;
  userAgent: string | null;
  ip: string | null;
  createdAt: ISODate;
  lastSeenAt: ISODate;
}

export interface Address {
  id: string;
  name: string;
  phone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  pincode: string;
  type: 'HOME' | 'WORK' | 'OTHER';
  isDefault: boolean;
}

// ── catalog ──────────────────────────────────────────────────────────────────
export interface CategoryNode {
  id: string;
  name: string;
  slug: string;
  imageUrl: string | null;
  parentId: string | null;
  productCount?: number;
  children: CategoryNode[];
}

export interface CategoryDetail {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  metaTitle: string | null;
  metaDescription: string | null;
  breadcrumbs: { name: string; slug: string }[];
  children: { id: string; name: string; slug: string; imageUrl: string | null }[];
}

export interface BrandSummary {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
}

export interface ProductCard {
  id: string;
  slug: string;
  title: string;
  brand: BrandSummary | null;
  imageUrl: string | null;
  /** second image for hover swap */
  hoverImageUrl: string | null;
  pricePaise: number;
  mrpPaise: number;
  discountPercent: number;
  ratingAvg: number;
  ratingCount: number;
  inStock: boolean;
  isCodAvailable: boolean;
  freeDelivery: boolean;
  deliveryEstimate: string;
  defaultVariantId: string;
  badges: string[];
}

export interface SpecGroup {
  group: string;
  items: { label: string; value: string }[];
}

export interface ProductImage {
  id: string;
  url: string;
  alt: string | null;
  variantId: string | null;
}

export interface ProductVariant {
  id: string;
  sku: string;
  title: string | null;
  color: string | null;
  colorHex: string | null;
  size: string | null;
  attributes: Record<string, string>;
  pricePaise: number;
  mrpPaise: number;
  discountPercent: number;
  inStock: boolean;
  /** capped at LIMITS.maxQtyPerLine for public responses */
  availableQty: number;
  isDefault: boolean;
}

export interface ProductDetail extends ProductCard {
  description: string;
  highlights: string[];
  specifications: SpecGroup[];
  images: ProductImage[];
  variants: ProductVariant[];
  options: { name: 'color' | 'size'; values: { value: string; hex?: string | null }[] }[];
  category: { id: string; name: string; slug: string; breadcrumbs: { name: string; slug: string }[] };
  seller: { id: string; storeName: string; slug: string; ratingAvg: number | null; joinedAt: ISODate };
  isReturnable: boolean;
  returnWindowDays: number;
  warranty: string | null;
  countryOfOrigin: string;
  manufacturerDetails: string | null;
  ratingBreakdown: Record<'1' | '2' | '3' | '4' | '5', number>;
  metaTitle: string | null;
  metaDescription: string | null;
  tags: string[];
  updatedAt: ISODate;
}

export interface SearchFacets {
  categories: { slug: string; name: string; count: number }[];
  brands: { slug: string; name: string; count: number }[];
  colors: { value: string; count: number }[];
  sizes: { value: string; count: number }[];
  price: { minPaise: number; maxPaise: number };
}

export interface SearchResult extends Paginated<ProductCard> {
  facets: SearchFacets;
  /** spelling suggestion from trigram similarity when there are few results */
  didYouMean: string | null;
}

export interface Review {
  id: string;
  rating: number;
  title: string | null;
  body: string | null;
  images: string[];
  author: string;
  verifiedPurchase: boolean;
  helpfulCount: number;
  createdAt: ISODate;
}

export interface ReviewSummary {
  ratingAvg: number;
  ratingCount: number;
  breakdown: Record<'1' | '2' | '3' | '4' | '5', number>;
}

// ── homepage / cms ───────────────────────────────────────────────────────────
export interface Banner {
  id: string;
  title: string;
  subtitle: string | null;
  imageUrl: string;
  mobileImageUrl: string | null;
  linkUrl: string | null;
  ctaLabel: string | null;
  bgColor: string | null;
}

export type HomeSectionType =
  | 'HERO_BANNERS'
  | 'DEALS'
  | 'FLASH_SALE'
  | 'BEST_SELLERS'
  | 'TRENDING'
  | 'NEW_ARRIVALS'
  | 'RECOMMENDED'
  | 'TOP_BRANDS'
  | 'FEATURED_CATEGORIES'
  | 'RECENTLY_VIEWED'
  | 'PRODUCT_LIST'
  | 'PROMO_STRIP';

export interface HomeSection {
  id: string;
  type: HomeSectionType;
  title: string;
  subtitle: string | null;
  /** FLASH_SALE countdown target */
  endsAt: ISODate | null;
  viewAllUrl: string | null;
  products?: ProductCard[];
  banners?: Banner[];
  brands?: BrandSummary[];
  categories?: { id: string; name: string; slug: string; imageUrl: string | null }[];
}

export interface HomePage {
  sections: HomeSection[];
}

// ── cart / checkout ──────────────────────────────────────────────────────────
export interface CartLine {
  id: string;
  variantId: string;
  productId: string;
  slug: string;
  title: string;
  variantTitle: string | null;
  imageUrl: string | null;
  sellerName: string;
  quantity: number;
  unitPricePaise: number;
  unitMrpPaise: number;
  lineTotalPaise: number;
  inStock: boolean;
  availableQty: number;
  isCodAvailable: boolean;
}

export interface CartView {
  id: string;
  items: CartLine[];
  summary: PriceSummary;
  coupon: { code: string; applied: boolean; discountPaise: number; message: string | null } | null;
  /** human readable problems (price changed, out of stock, quantity reduced) */
  warnings: string[];
}

export interface CheckoutQuote {
  summary: PriceSummary;
  coupon: { code: string; applied: boolean; discountPaise: number; message: string | null } | null;
  codAllowed: boolean;
  codUnavailableReason: string | null;
  razorpayEnabled: boolean;
  deliveryEstimate: string;
  warnings: string[];
}

export interface PlaceOrderResponse {
  order: OrderDetail;
  /** present for RAZORPAY: open Razorpay Checkout with these */
  payment: {
    provider: 'RAZORPAY';
    keyId: string;
    razorpayOrderId: string;
    amountPaise: number;
    currency: 'INR';
    name: string;
    description: string;
    prefill: { name: string; email: string | null; contact: string | null };
  } | null;
}

// ── orders ───────────────────────────────────────────────────────────────────
export type PaymentMethod = 'RAZORPAY' | 'COD';
export type PaymentStatus =
  | 'PENDING'
  | 'CREATED'
  | 'AUTHORIZED'
  | 'CAPTURED'
  | 'FAILED'
  | 'REFUNDED'
  | 'PARTIALLY_REFUNDED';

export interface OrderSummary {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  totalPaise: number;
  /** Units ordered (sum of quantities). */
  itemCount: number;
  /** Distinct order lines (products/variants) — use for "+N more items". */
  lineCount: number;
  previewItems: { title: string; imageUrl: string | null }[];
  placedAt: ISODate;
  deliveredAt: ISODate | null;
}

export interface TrackingEventView {
  status: OrderStatus | null;
  description: string;
  location: string | null;
  occurredAt: ISODate;
}

export interface OrderItemView {
  id: string;
  productId: string;
  slug: string;
  title: string;
  variantTitle: string | null;
  imageUrl: string | null;
  sku: string;
  sellerName: string;
  quantity: number;
  unitPricePaise: number;
  unitMrpPaise: number;
  lineTotalPaise: number;
  couponDiscountPaise: number;
  status: OrderStatus;
  canCancel: boolean;
  canReturn: boolean;
  returnWindowEndsAt: ISODate | null;
  canReview: boolean;
  returnRequest: { id: string; status: ReturnStatus; reason: ReturnReason } | null;
}

export interface ShipmentView {
  id: string;
  sellerName: string;
  status: OrderStatus;
  courierName: string | null;
  awbCode: string | null;
  trackingUrl: string | null;
  expectedDeliveryAt: ISODate | null;
  shippedAt: ISODate | null;
  deliveredAt: ISODate | null;
  itemIds: string[];
  events: TrackingEventView[];
  invoiceAvailable: boolean;
}

export interface RefundView {
  id: string;
  amountPaise: number;
  status: 'PENDING' | 'PROCESSED' | 'FAILED';
  reason: string | null;
  createdAt: ISODate;
  processedAt: ISODate | null;
}

export interface OrderDetail {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  placedAt: ISODate;
  /** pending online payments expire at this time (stock is released) */
  expiresAt: ISODate | null;
  shippingAddress: Omit<Address, 'id' | 'isDefault'>;
  items: OrderItemView[];
  shipments: ShipmentView[];
  refunds: RefundView[];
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
  canCancel: boolean;
  cancelReason: string | null;
}

export interface ReturnRequestView {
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
}

// ── notifications ────────────────────────────────────────────────────────────
export interface NotificationView {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown> | null;
  readAt: ISODate | null;
  createdAt: ISODate;
}

// ── sellers ──────────────────────────────────────────────────────────────────
export type SellerStatus = 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
export type ProductStatus = 'DRAFT' | 'PENDING_REVIEW' | 'ACTIVE' | 'REJECTED' | 'ARCHIVED';

export interface SellerPublicProfile {
  id: string;
  storeName: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  ratingAvg: number | null;
  productCount: number;
  joinedAt: ISODate;
  location: string | null;
}

// ── AI ───────────────────────────────────────────────────────────────────────
export interface AiChatResponse {
  conversationId: string;
  reply: string;
  /** products the assistant referenced, with live prices */
  products: ProductCard[];
  /** admin assistant: actions awaiting explicit confirmation */
  pendingActions?: { id: string; summary: string; actionType: string; expiresAt: ISODate }[];
  /** support assistant suggested escalating to a human */
  escalationSuggested?: boolean;
}

export interface AiProductContent {
  seoTitle: string;
  description: string;
  highlights: string[];
  specifications: SpecGroup[];
  searchKeywords: string[];
  metaTitle: string;
  metaDescription: string;
}
