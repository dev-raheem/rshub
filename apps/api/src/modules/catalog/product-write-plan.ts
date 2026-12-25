import { slugify, type VariantInput } from '@rshub/shared';

/**
 * Pure planning logic for product writes (seller + admin): slug generation, variant upsert plans,
 * image URL validation and "does this edit need re-moderation" detection.
 */

export class PlanError extends Error {
  constructor(
    message: string,
    readonly kind: 'variants' | 'image',
    readonly details?: unknown,
  ) {
    super(message);
  }
}

/** slugify(title) + "-" + suffix, max 80 chars; non-latin titles fall back to "product". */
export function productSlug(title: string, suffix: string): string {
  const base = slugify(title).slice(0, 80 - suffix.length - 1).replace(/-+$/g, '') || 'product';
  return `${base}-${suffix}`;
}

export interface ExistingVariant {
  id: string;
  sku: string;
  title: string | null;
  color: string | null;
  colorHex: string | null;
  size: string | null;
  attributes: Record<string, string>;
  isDefault: boolean;
  isActive: boolean;
  stock: number;
}

export interface VariantWrite {
  input: VariantInput;
  position: number;
  isActive: boolean;
  isDefault: boolean;
}

export interface VariantPlan {
  creates: VariantWrite[];
  updates: (VariantWrite & { id: string; existing: ExistingVariant; descriptiveChange: boolean; stockChanged: boolean })[];
  /** existing variants missing from the payload: deactivated (never deleted — orders reference them) */
  deactivate: ExistingVariant[];
  /** true when a new active variant is added or an existing one's descriptive fields change */
  contentChange: boolean;
}

const norm = (v: string | null | undefined) => (v === undefined || v === null || v === '' ? null : v);

function sameAttributes(a: Record<string, string>, b: Record<string, string>): boolean {
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]);
}

/**
 * Full-upsert semantics: payload variants are matched to existing ones by `id`, else by `sku`;
 * unmatched payload variants are created; existing variants absent from the payload are deactivated.
 * Exactly one active variant ends up as default.
 */
export function planVariants(existing: ExistingVariant[], inputs: VariantInput[], opts: { creating: boolean }): VariantPlan {
  const byId = new Map(existing.map((v) => [v.id, v]));
  const bySku = new Map(existing.map((v) => [v.sku, v]));
  const seenSku = new Set<string>();
  const seenIds = new Set<string>();
  const matched: (ExistingVariant | null)[] = [];

  inputs.forEach((input, i) => {
    const skuKey = input.sku.toLowerCase();
    if (seenSku.has(skuKey)) throw new PlanError(`Duplicate SKU "${input.sku}" in variants.`, 'variants', { index: i });
    seenSku.add(skuKey);
    if (input.id) {
      if (opts.creating) throw new PlanError('Variant ids are only allowed when updating a product.', 'variants', { index: i });
      const ex = byId.get(input.id);
      if (!ex) throw new PlanError('Unknown variant id for this product.', 'variants', { index: i, id: input.id });
      if (seenIds.has(ex.id)) throw new PlanError('The same variant appears twice.', 'variants', { index: i });
      seenIds.add(ex.id);
      matched.push(ex);
      return;
    }
    const ex = bySku.get(input.sku);
    if (ex && !seenIds.has(ex.id)) {
      seenIds.add(ex.id);
      matched.push(ex);
    } else {
      matched.push(null);
    }
  });

  const activeFlags = inputs.map((v) => v.isActive !== false);
  if (!activeFlags.some(Boolean)) throw new PlanError('At least one variant must be active.', 'variants');

  // default: first active variant flagged isDefault → current default (if kept active) → first active
  let defaultIdx = inputs.findIndex((v, i) => v.isDefault === true && activeFlags[i]);
  if (defaultIdx < 0) defaultIdx = matched.findIndex((m, i) => !!m?.isDefault && activeFlags[i]);
  if (defaultIdx < 0) defaultIdx = activeFlags.indexOf(true);

  const plan: VariantPlan = { creates: [], updates: [], deactivate: [], contentChange: false };
  inputs.forEach((input, i) => {
    const write: VariantWrite = { input, position: i, isActive: activeFlags[i]!, isDefault: i === defaultIdx };
    const ex = matched[i];
    if (!ex) {
      plan.creates.push(write);
      if (write.isActive) plan.contentChange = true;
      return;
    }
    const descriptiveChange =
      norm(input.title) !== norm(ex.title) ||
      norm(input.color) !== norm(ex.color) ||
      norm(input.colorHex)?.toLowerCase() !== norm(ex.colorHex)?.toLowerCase() ||
      norm(input.size) !== norm(ex.size) ||
      !sameAttributes(input.attributes ?? {}, ex.attributes) ||
      input.sku !== ex.sku ||
      (write.isActive && !ex.isActive);
    if (descriptiveChange && write.isActive) plan.contentChange = true;
    plan.updates.push({ ...write, id: ex.id, existing: ex, descriptiveChange, stockChanged: input.stock !== ex.stock });
  });
  plan.deactivate = existing.filter((v) => !seenIds.has(v.id) && v.isActive);
  return plan;
}

// ── images ───────────────────────────────────────────────────────────────────
export interface ImageInput {
  url: string;
  alt?: string;
  variantSku?: string;
}

const SAFE_KEY = /^[a-zA-Z0-9][a-zA-Z0-9/_.-]{0,400}$/;

/**
 * Image URLs must be our storage's public URLs (`allowedPrefixes`, e.g. `${publicUrl('product/')}`)
 * followed by a safe object key, or already be attached to this product (`grandfathered`).
 * `variantSku` must reference a SKU from the payload.
 */
export function validateImages(images: ImageInput[], allowedPrefixes: string[], grandfathered: Set<string>, skus: Set<string>): void {
  images.forEach((img, i) => {
    const okUrl =
      grandfathered.has(img.url) ||
      allowedPrefixes.some((p) => {
        if (!img.url.startsWith(p)) return false;
        const key = img.url.slice(p.length);
        return SAFE_KEY.test(key) && !key.includes('..');
      });
    if (!okUrl) {
      throw new PlanError('Images must be uploaded through RSHUB (POST /uploads/images?purpose=product).', 'image', { index: i, url: img.url });
    }
    if (img.variantSku && !skus.has(img.variantSku)) {
      throw new PlanError(`Image variantSku "${img.variantSku}" does not match any variant SKU.`, 'image', { index: i });
    }
  });
}

// ── moderation ───────────────────────────────────────────────────────────────
export interface ContentSnapshot {
  title: string;
  description: string;
  highlights: string[];
  specifications: unknown;
  categoryId: string;
  brandId: string | null;
  images: { url: string; alt: string | null; variantSku: string | null }[];
}

/** Content edits (title, description, highlights, specs, category, brand, images) need re-moderation. */
export function contentChanged(before: ContentSnapshot, after: ContentSnapshot): boolean {
  const canon = (s: ContentSnapshot) =>
    JSON.stringify([
      s.title,
      s.description,
      s.highlights,
      s.specifications ?? [],
      s.categoryId,
      s.brandId ?? null,
      s.images.map((i) => [i.url, i.alt ?? null, i.variantSku ?? null]),
    ]);
  return canon(before) !== canon(after);
}
