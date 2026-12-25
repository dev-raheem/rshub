import {
  brandUpsertSchema,
  categoryUpsertSchema,
  productSearchSchema,
  productUpsertSchema,
  zId,
  zPaise,
} from '@rshub/shared';
import { z } from 'zod';
import { pageQuerySchema } from '../../common/http/pagination.js';

/**
 * Catalog request schemas that are specific to this module. Shared contract schemas
 * (productUpsertSchema, categoryUpsertSchema, …) come from @rshub/shared and are only wrapped here.
 */

export const PRODUCT_STATUSES = ['DRAFT', 'PENDING_REVIEW', 'ACTIVE', 'REJECTED', 'ARCHIVED'] as const;

/** Query-string boolean: accepts true/false/1/0 (z.coerce.boolean would turn "false" into true). */
export const zBoolQuery = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .transform((v) => v === true || v === 'true' || v === '1');

/** `?brand=a&brand=b` or `?brand=a,b` → ['a','b'] (trimmed, lower-cased, deduped, max 20). */
const zListParam = z
  .union([z.string().max(1000), z.array(z.string().max(200)).max(20)])
  .optional()
  .transform((v) => normalizeListParam(v));

export function normalizeListParam(v: string | string[] | undefined): string[] {
  if (v === undefined) return [];
  const parts = (Array.isArray(v) ? v : [v]).flatMap((s) => s.split(','));
  const out: string[] = [];
  for (const p of parts) {
    const t = p.trim().toLowerCase().slice(0, 80);
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= 20) break;
  }
  return out;
}

/** GET /products and GET /stores/:slug/products — productSearchSchema with robust list/boolean parsing. */
export const catalogSearchSchema = productSearchSchema.extend({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  brand: zListParam,
  color: zListParam,
  size: zListParam,
  inStock: zBoolQuery.optional(),
  category: z.string().trim().toLowerCase().max(80).optional(),
  seller: z.string().trim().toLowerCase().max(80).optional(),
});
export type CatalogSearchInput = z.infer<typeof catalogSearchSchema>;

export const suggestQuerySchema = z.object({ q: z.string().trim().min(1).max(60) });

export const byIdsQuerySchema = z.object({
  ids: z
    .string()
    .max(64 * 50 + 49)
    .transform((s) => Array.from(new Set(s.split(',').map((x) => x.trim()).filter(Boolean))))
    .pipe(z.array(zId).max(50, 'Request at most 50 products at a time')),
});

export const relatedQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(24).default(12) });

export const sitemapQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(5000).default(1000),
});

export const brandListQuerySchema = z.object({ featured: zBoolQuery.optional() });

export const slugParam = z.string().trim().toLowerCase().min(1).max(120);

// ── products (seller / admin) ─────────────────────────────────────────────────

/**
 * Turn an object schema into a PATCH schema: every field optional and NO defaults applied
 * (zod 4's .partial() still applies `.default()` values, which would wipe fields on partial updates).
 */
function toPatchSchema<S extends z.ZodRawShape>(schema: z.ZodObject<S>) {
  const shape: Record<string, z.ZodType> = {};
  for (const [key, field] of Object.entries(schema.shape)) {
    const f = field as z.ZodType;
    shape[key] = (f instanceof z.ZodDefault ? (f.removeDefault() as z.ZodType) : f).optional();
  }
  return z.object(shape) as unknown as z.ZodObject<{ [K in keyof S]: z.ZodOptional<z.ZodType<Exclude<z.output<S[K]>, undefined>, z.input<S[K]>>> }>;
}

export const productCreateSchema = productUpsertSchema.extend({ saveAsDraft: z.boolean().optional() });
export type ProductCreateInput = z.infer<typeof productCreateSchema>;

export const productPatchSchema = toPatchSchema(productUpsertSchema);
export type ProductPatchInput = z.infer<typeof productPatchSchema>;

export const sellerProductListSchema = pageQuerySchema.extend({
  status: z.enum(PRODUCT_STATUSES).optional(),
  q: z.string().trim().max(120).optional(),
});
export type SellerProductListQuery = z.infer<typeof sellerProductListSchema>;

export const adminProductListSchema = sellerProductListSchema.extend({
  sellerId: zId.optional(),
  categoryId: zId.optional(),
  featured: zBoolQuery.optional(),
});
export type AdminProductListQuery = z.infer<typeof adminProductListSchema>;

export const stockAdjustSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('set'), value: z.number().int().min(0).max(1_000_000), note: z.string().trim().max(300).optional() }),
  z.object({ mode: z.literal('delta'), value: z.number().int().min(-1_000_000).max(1_000_000), note: z.string().trim().max(300).optional() }),
]);
export type StockAdjustInput = z.infer<typeof stockAdjustSchema>;

export const variantPriceSchema = z
  .object({
    pricePaise: zPaise.refine((v) => v >= 100, 'Price must be at least ₹1'),
    mrpPaise: zPaise,
  })
  .refine((v) => v.mrpPaise >= v.pricePaise, { message: 'MRP must be greater than or equal to the selling price', path: ['mrpPaise'] });
export type VariantPriceInput = z.infer<typeof variantPriceSchema>;

export const inventoryListSchema = pageQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  lowStockOnly: zBoolQuery.optional(),
});
export type InventoryListQuery = z.infer<typeof inventoryListSchema>;

export const adminLowStockSchema = pageQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  sellerId: zId.optional(),
});
export type AdminLowStockQuery = z.infer<typeof adminLowStockSchema>;

export const inventoryLogsSchema = pageQuerySchema.extend({ variantId: zId.optional() });
export type InventoryLogsQuery = z.infer<typeof inventoryLogsSchema>;

export const rejectSchema = z.object({ reason: z.string().trim().min(5).max(500) });
export const featureSchema = z.object({ isFeatured: z.boolean() });

// ── categories / brands (admin) ──────────────────────────────────────────────
export const categoryCreateSchema = categoryUpsertSchema;
export type CategoryCreateInput = z.infer<typeof categoryCreateSchema>;
export const categoryPatchSchema = toPatchSchema(categoryUpsertSchema);
export type CategoryPatchInput = z.infer<typeof categoryPatchSchema>;

export const brandCreateSchema = brandUpsertSchema;
export type BrandCreateInput = z.infer<typeof brandCreateSchema>;
export const brandPatchSchema = toPatchSchema(brandUpsertSchema);
export type BrandPatchInput = z.infer<typeof brandPatchSchema>;

export const adminBrandListSchema = pageQuerySchema.extend({
  q: z.string().trim().max(80).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
export type AdminBrandListQuery = z.infer<typeof adminBrandListSchema>;
