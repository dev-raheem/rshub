import type { HomeSectionType } from '@rshub/shared';
import { zId, zSlug } from '@rshub/shared';
import { z } from 'zod';

/**
 * Link / image URLs rendered by web and mobile: only same-site paths ("/deals") or http(s) URLs.
 * Blocks javascript:, data: and protocol-relative ("//evil.example") values.
 */
export const zSafeUrl = z
  .string()
  .trim()
  .min(1)
  .max(2048)
  .refine((v) => /^\/(?![/\\])/.test(v) || /^https?:\/\/[^\s]+$/i.test(v), 'Use a path starting with "/" or an http(s) URL');

export const BANNER_PLACEMENTS = ['HOME_HERO', 'HOME_STRIP', 'CATEGORY_TOP'] as const;
export type BannerPlacement = (typeof BANNER_PLACEMENTS)[number];

export const HOME_SECTION_TYPES = [
  'HERO_BANNERS', 'DEALS', 'FLASH_SALE', 'BEST_SELLERS', 'TRENDING', 'NEW_ARRIVALS',
  'RECOMMENDED', 'TOP_BRANDS', 'FEATURED_CATEGORIES', 'RECENTLY_VIEWED', 'PRODUCT_LIST', 'PROMO_STRIP',
] as const satisfies readonly HomeSectionType[];

const zDateInput = z.coerce.date();
const scheduleOk = (v: { startsAt?: Date | null; endsAt?: Date | null }) => !v.startsAt || !v.endsAt || v.endsAt > v.startsAt;
const scheduleIssue = { message: 'End time must be after the start time', path: ['endsAt'] };

// ── banners ──────────────────────────────────────────────────────────────────
const bannerFields = {
  title: z.string().trim().min(1).max(120),
  subtitle: z.string().trim().max(240).nullable().optional(),
  imageUrl: zSafeUrl,
  mobileImageUrl: zSafeUrl.nullable().optional(),
  linkUrl: zSafeUrl.nullable().optional(),
  ctaLabel: z.string().trim().max(40).nullable().optional(),
  bgColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour like #1E4DD8').nullable().optional(),
  position: z.number().int().min(0).max(10_000).optional(),
  startsAt: zDateInput.nullable().optional(),
  endsAt: zDateInput.nullable().optional(),
};

export const bannerCreateSchema = z
  .object({ ...bannerFields, placement: z.enum(BANNER_PLACEMENTS).default('HOME_HERO'), isActive: z.boolean().default(true) })
  .refine(scheduleOk, scheduleIssue);
export type BannerCreateInput = z.infer<typeof bannerCreateSchema>;

/** PATCH: every field optional and NO defaults (zod 4 would otherwise fill them in). */
export const bannerUpdateSchema = z
  .object({
    ...bannerFields,
    title: bannerFields.title.optional(),
    imageUrl: bannerFields.imageUrl.optional(),
    placement: z.enum(BANNER_PLACEMENTS).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')
  .refine(scheduleOk, scheduleIssue);
export type BannerUpdateInput = z.infer<typeof bannerUpdateSchema>;

export const reorderSchema = z.object({
  ids: z
    .array(zId)
    .min(1)
    .max(200)
    .refine((ids) => new Set(ids).size === ids.length, 'Each id may appear only once'),
});

// ── homepage sections ────────────────────────────────────────────────────────
const zIdList = z
  .array(zId)
  .min(1)
  .max(24)
  .refine((ids) => new Set(ids).size === ids.length, 'Each id may appear only once');

const common = {
  /** number of items to show (products, brands, categories, banners) */
  limit: z.number().int().min(4).max(24).optional(),
  viewAllUrl: zSafeUrl.optional(),
};

const autoProducts = z.strictObject({ ...common, categorySlug: zSlug.optional() });

export const SECTION_CONFIG_SCHEMAS: Record<HomeSectionType, z.ZodType> = {
  HERO_BANNERS: z.strictObject(common),
  PROMO_STRIP: z.strictObject(common),
  DEALS: z
    .strictObject({ ...common, productIds: zIdList.optional(), categorySlug: zSlug.optional() })
    .refine((c) => !(c.productIds && c.categorySlug), { message: 'Use either productIds or categorySlug, not both', path: ['categorySlug'] }),
  FLASH_SALE: z.strictObject({
    ...common,
    productIds: zIdList,
    endsAt: z.iso.datetime({ offset: true }).refine((v) => new Date(v).getTime() > Date.now(), 'The flash sale must end in the future'),
  }),
  BEST_SELLERS: autoProducts,
  TRENDING: autoProducts,
  NEW_ARRIVALS: autoProducts,
  PRODUCT_LIST: z
    .strictObject({ ...common, productIds: zIdList.optional(), categorySlug: zSlug.optional() })
    .refine((c) => !!c.productIds !== !!c.categorySlug, { message: 'Provide exactly one of productIds or categorySlug', path: ['productIds'] }),
  TOP_BRANDS: z.strictObject({ ...common, brandIds: zIdList.optional() }),
  FEATURED_CATEGORIES: z.strictObject({ ...common, categoryIds: zIdList.optional() }),
  RECOMMENDED: z.strictObject(common),
  RECENTLY_VIEWED: z.strictObject(common),
};

export interface SectionConfig {
  limit?: number;
  viewAllUrl?: string;
  productIds?: string[];
  categoryIds?: string[];
  brandIds?: string[];
  categorySlug?: string;
  /** FLASH_SALE countdown target (ISO-8601) */
  endsAt?: string;
}

export type ConfigParseResult = { ok: true; config: SectionConfig } | { ok: false; issues: { path: string; message: string }[] };

/** Validate a section's `config` JSON for its type (pure; unit tested). */
export function parseSectionConfig(type: HomeSectionType, raw: unknown): ConfigParseResult {
  const r = SECTION_CONFIG_SCHEMAS[type].safeParse(raw ?? {});
  if (r.success) return { ok: true, config: r.data as SectionConfig };
  return { ok: false, issues: r.error.issues.map((i) => ({ path: ['config', ...i.path.map(String)].join('.'), message: i.message })) };
}

const sectionFields = {
  title: z.string().trim().min(1).max(120),
  subtitle: z.string().trim().max(240).nullable().optional(),
  position: z.number().int().min(0).max(10_000).optional(),
  startsAt: zDateInput.nullable().optional(),
  endsAt: zDateInput.nullable().optional(),
  config: z.record(z.string(), z.unknown()).optional(),
};

export const sectionCreateSchema = z
  .object({ ...sectionFields, type: z.enum(HOME_SECTION_TYPES), isActive: z.boolean().default(true) })
  .refine(scheduleOk, scheduleIssue);
export type SectionCreateInput = z.infer<typeof sectionCreateSchema>;

/** The section type is immutable; `config`, when sent, replaces the whole config. */
export const sectionUpdateSchema = z
  .object({ ...sectionFields, title: sectionFields.title.optional(), isActive: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')
  .refine(scheduleOk, scheduleIssue);
export type SectionUpdateInput = z.infer<typeof sectionUpdateSchema>;

/** Is a schedule window open at `now`? (null bounds are open-ended) */
export function isLive(row: { isActive: boolean; startsAt: Date | null; endsAt: Date | null }, now: Date): boolean {
  return row.isActive && (!row.startsAt || row.startsAt <= now) && (!row.endsAt || row.endsAt > now);
}
