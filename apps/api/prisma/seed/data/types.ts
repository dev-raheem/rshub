import type { SpecGroup } from '@rshub/shared';
import type { PhotoKey } from './images.js';

/** Keys of the demo sellers in data/sellers.ts. */
export type SellerKey = 'technest' | 'gadgetgully' | 'threadline' | 'rasoiroom' | 'rangrez' | 'khelkitab';

/** Review voice used to pick realistic review text (data/reviews.ts). */
export type ReviewGroup =
  | 'phone'
  | 'audio'
  | 'electronics'
  | 'laptop'
  | 'computer'
  | 'apparel'
  | 'ethnic'
  | 'kids'
  | 'shoes'
  | 'watch'
  | 'bag'
  | 'jewellery'
  | 'accessory'
  | 'grocery'
  | 'kitchen'
  | 'furniture'
  | 'beauty'
  | 'sports'
  | 'fitness'
  | 'book'
  | 'toy'
  | 'auto';

export interface SeedVariant {
  sku: string;
  /** shown in the cart / order, e.g. "8 GB RAM · 128 GB · Midnight Black" */
  title?: string;
  color?: string;
  colorHex?: string;
  size?: string;
  attributes?: Record<string, string>;
  pricePaise: number;
  mrpPaise: number;
  stock: number;
  weightGrams: number;
}

/** A generated (not photographed) gallery image, e.g. the cover of a fictional book. */
export interface GeneratedCover {
  kind: 'book-cover';
  title: string;
  subtitle?: string;
  author: string;
  color: string;
  accent: string;
}

export type SeedImageRef = PhotoKey | GeneratedCover;

export interface SeedProduct {
  slug: string;
  title: string;
  /** category slug (packages/shared DEFAULT_CATEGORY_TREE) */
  category: string;
  /** brand slug (data/brands.ts) */
  brand: string;
  seller: SellerKey;
  review: ReviewGroup;
  /** long-form description; paragraphs separated by a blank line */
  description: string;
  highlights: string[];
  specifications: SpecGroup[];
  /** first variant is the default */
  variants: SeedVariant[];
  images: SeedImageRef[];
  tags: string[];
  searchKeywords: string[];
  warranty?: string | null;
  countryOfOrigin?: string;
  manufacturerDetails?: string;
  isCodAvailable?: boolean;
  isReturnable?: boolean;
  returnWindowDays?: number;
  isFeatured?: boolean;
  lowStockThreshold?: number;
}

export interface SeedBrand {
  slug: string;
  name: string;
  description: string;
  tagline: string;
  color: string;
  accent: string;
  isFeatured: boolean;
}

export interface SeedSeller {
  key: SellerKey;
  email: string;
  ownerName: string;
  ownerPhone: string;
  storeName: string;
  slug: string;
  legalName: string;
  businessType: 'INDIVIDUAL' | 'PROPRIETORSHIP' | 'PARTNERSHIP' | 'LLP' | 'PRIVATE_LIMITED' | 'PUBLIC_LIMITED';
  gstin: string;
  pan: string;
  phone: string;
  supportEmail: string;
  description: string;
  returnPolicy: string;
  pickup: { line1: string; line2?: string; city: string; state: string; pincode: string };
  bank: { holder: string; account: string; ifsc: string; name: string };
  color: string;
  accent: string;
  banner: PhotoKey;
  /** days before "now" when the store was approved (for realistic "joined" dates) */
  joinedDaysAgo: number;
}

export interface SeedAddress {
  name: string;
  phone: string;
  line1: string;
  line2?: string;
  landmark?: string;
  city: string;
  state: string;
  pincode: string;
  type: 'HOME' | 'WORK' | 'OTHER';
}

export interface SeedCustomer {
  email: string;
  name: string;
  phone: string;
  addresses: SeedAddress[];
  joinedDaysAgo: number;
}
