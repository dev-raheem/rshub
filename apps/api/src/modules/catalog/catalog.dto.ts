import type { BrandSummary, ISODate, ProductStatus, SellerStatus, SpecGroup } from '@rshub/shared';

/**
 * Response shapes specific to the catalog module (public shapes such as ProductCard, ProductDetail,
 * CategoryNode, SearchResult… come from @rshub/shared/types). Documented in docs/api/catalog.md.
 */

/** GET /products/suggest */
export interface SearchSuggestions {
  products: { id: string; title: string; slug: string; imageUrl: string | null }[];
  categories: { name: string; slug: string }[];
  brands: { name: string; slug: string; logoUrl: string | null }[];
}

/** GET /brands/:slug */
export interface BrandDetail extends BrandSummary {
  description: string | null;
  isFeatured: boolean;
  /** publicly visible products of this brand */
  productCount: number;
}

/** GET /sitemap/products, GET /sitemap/categories */
export interface SitemapEntry {
  slug: string;
  updatedAt: ISODate;
}

// ── seller / admin product management ────────────────────────────────────────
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

// ── inventory ────────────────────────────────────────────────────────────────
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

export interface InventoryLogView {
  id: string;
  variantId: string;
  sku: string;
  delta: number;
  stockAfter: number;
  reason: 'INITIAL' | 'RESTOCK' | 'ADJUSTMENT' | 'ORDER' | 'ORDER_CANCELLED' | 'ORDER_EXPIRED' | 'RETURN';
  referenceId: string | null;
  note: string | null;
  createdAt: ISODate;
}

/** PATCH /seller/variants/:id/stock, PATCH /admin/variants/:id/stock */
export interface StockAdjustResult {
  variantId: string;
  stock: number;
  totalStock: number;
}

// ── admin categories / brands ────────────────────────────────────────────────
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
  /** products (any status, incl. archived) directly in this category — must be 0 to delete */
  productCount: number;
  /** publicly visible products in this category and all descendants */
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
  /** products (any status) referencing this brand — must be 0 to delete */
  productCount: number;
  createdAt: ISODate;
  updatedAt: ISODate;
}
