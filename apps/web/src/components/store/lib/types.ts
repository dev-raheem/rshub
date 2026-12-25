import type { BrandSummary, ISODate, ProductCard } from '@rshub/shared';

/**
 * Response shapes of public endpoints that are not in @rshub/shared/types (taken from the API
 * source: catalog.dto.ts, settings.controller.ts, coupon-dto.ts, recommendations.dto.ts,
 * fulfilment.dto.ts, reviews-dto.ts).
 */

/** GET /settings/public */
export interface PublicSettings {
  freeShippingThresholdPaise: number;
  shippingFeePaise: number;
  codEnabled: boolean;
  codFeePaise: number;
  codMaxOrderPaise: number;
  returnWindowDays: number;
  grievanceOfficer: { name: string; email: string; phone: string; address: string };
  legalEntity: { name: string; gstin: string; cin: string; address: string };
  razorpayEnabled: boolean;
}

/** GET /products/suggest?q= */
export interface SearchSuggestions {
  products: { id: string; title: string; slug: string; imageUrl: string | null }[];
  categories: { name: string; slug: string }[];
  brands: { name: string; slug: string; logoUrl: string | null }[];
}

/** GET /brands/:slug */
export interface BrandDetail extends BrandSummary {
  description: string | null;
  isFeatured: boolean;
  productCount: number;
}

/** GET /sitemap/products, GET /sitemap/categories */
export interface SitemapEntry {
  slug: string;
  updatedAt: ISODate;
}

/** GET /coupons/available */
export interface AvailableCoupon {
  code: string;
  description: string | null;
  type: 'PERCENT' | 'FLAT' | 'FREE_SHIPPING';
  value: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  endsAt: ISODate | null;
  firstOrderOnly: boolean;
  categoryIds: string[];
  label: string;
}

/** GET /recommendations/* */
export interface RecommendationList {
  items: ProductCard[];
  personalized: boolean;
  strategy: string;
}

/** GET /shipping/serviceability */
export interface Serviceability {
  serviceable: boolean;
  etaDays: number | null;
  deliveryEstimate: string | null;
  codAvailable: boolean;
}

/** POST /reviews/:id/helpful */
export interface HelpfulVote {
  helpfulCount: number;
  counted: boolean;
}
