/**
 * Catalog-specific machine-readable error codes (ApiErrorBody.code). Generic codes
 * (NOT_FOUND, VALIDATION_FAILED, INVALID_STATUS_TRANSITION, SELLER_NOT_APPROVED…) come from
 * common/errors/app-exception.ts.
 */
export const CatalogErrorCode = {
  /** category still has products, children or commission rules (409) */
  CATEGORY_NOT_EMPTY: 'CATEGORY_NOT_EMPTY',
  /** re-parenting under itself / its own descendant, unknown parent, or tree too deep (400) */
  CATEGORY_INVALID_PARENT: 'CATEGORY_INVALID_PARENT',
  /** brand is referenced by products (409) */
  BRAND_IN_USE: 'BRAND_IN_USE',
  /** slug or name already used by another category/brand (409) */
  SLUG_TAKEN: 'SLUG_TAKEN',
  /** one or more SKUs already belong to another product (409) */
  SKU_TAKEN: 'SKU_TAKEN',
  /** image URL is not one of our storage public URLs, or variantSku does not match a variant (400) */
  INVALID_IMAGE: 'INVALID_IMAGE',
  /** categoryId unknown or inactive (400) */
  INVALID_CATEGORY: 'INVALID_CATEGORY',
  /** brandId unknown (400) */
  INVALID_BRAND: 'INVALID_BRAND',
  /** variant payload problems: unknown id, duplicate SKU, no active variant… (400) */
  INVALID_VARIANTS: 'INVALID_VARIANTS',
  /** the product is archived and can no longer be edited (409) */
  PRODUCT_ARCHIVED: 'PRODUCT_ARCHIVED',
} as const;
export type CatalogErrorCode = (typeof CatalogErrorCode)[keyof typeof CatalogErrorCode];

/** True for a Prisma unique-constraint violation (P2002), optionally on a specific column. */
export function isUniqueViolation(err: unknown, field?: string): boolean {
  if (!err || typeof err !== 'object' || (err as { code?: unknown }).code !== 'P2002') return false;
  if (!field) return true;
  const meta = (err as { meta?: { target?: unknown; driverAdapterError?: unknown } }).meta;
  const haystack = JSON.stringify(meta ?? {}) + String((err as { message?: unknown }).message ?? '');
  return haystack.includes(field);
}
