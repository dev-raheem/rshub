import type { ProductImage, ProductVariant } from '@rshub/shared';

/**
 * Variant selection for the product page: colour and size options map onto concrete variants.
 * The selected variant drives price, stock and images, and is mirrored in the `?variant=` param.
 */
export type OptionName = 'color' | 'size';
export interface Selection {
  color: string | null;
  size: string | null;
}

const eq = (a: string | null | undefined, b: string | null | undefined) => (a ?? '').toLowerCase() === (b ?? '').toLowerCase();

export function selectionOf(v: ProductVariant | null | undefined): Selection {
  return { color: v?.color ?? null, size: v?.size ?? null };
}

/** The variant whose colour and size match the selection (ignoring axes the variant does not use). */
export function findVariant(variants: ProductVariant[], sel: Selection): ProductVariant | null {
  return variants.find((v) => (v.color === null || eq(v.color, sel.color)) && (v.size === null || eq(v.size, sel.size))) ?? null;
}

/** Initial variant: the one named by ?variant=, else the default, else the first in stock, else the first. */
export function initialVariant(variants: ProductVariant[], variantParam?: string | null): ProductVariant | null {
  if (variants.length === 0) return null;
  return (
    (variantParam ? variants.find((v) => v.id === variantParam) : undefined) ??
    variants.find((v) => v.isDefault && v.inStock) ??
    variants.find((v) => v.inStock) ??
    variants.find((v) => v.isDefault) ??
    variants[0]!
  );
}

export type OptionState = 'available' | 'out-of-stock' | 'unavailable';

/**
 * State of an option value given the other axis' current choice: whether a variant exists with
 * that combination and whether it is in stock. Colours are judged on their own when no size fits.
 */
export function optionState(variants: ProductVariant[], name: OptionName, value: string, sel: Selection): OptionState {
  const other: OptionName = name === 'color' ? 'size' : 'color';
  const otherValue = sel[other];
  const withValue = variants.filter((v) => eq(v[name], value));
  if (withValue.length === 0) return 'unavailable';
  const combo = otherValue ? withValue.filter((v) => v[other] === null || eq(v[other], otherValue)) : withValue;
  if (combo.length === 0) return name === 'color' ? (withValue.some((v) => v.inStock) ? 'available' : 'out-of-stock') : 'unavailable';
  return combo.some((v) => v.inStock) ? 'available' : 'out-of-stock';
}

/**
 * Choose a value on one axis: keep the other axis if that combination exists, otherwise move to the
 * best variant carrying the chosen value (in stock first).
 */
export function chooseOption(variants: ProductVariant[], current: Selection, name: OptionName, value: string): ProductVariant | null {
  const wanted: Selection = { ...current, [name]: value };
  const exact = findVariant(variants, wanted);
  if (exact) return exact;
  const candidates = variants.filter((v) => eq(v[name], value));
  return candidates.find((v) => v.inStock) ?? candidates[0] ?? null;
}

/** Images for the selected variant first (its own images), then the shared product images. */
export function imagesForVariant(images: ProductImage[], variantId: string | null | undefined): ProductImage[] {
  if (!variantId) return images.filter((i) => !i.variantId).length ? images.filter((i) => !i.variantId) : images;
  const own = images.filter((i) => i.variantId === variantId);
  const shared = images.filter((i) => !i.variantId);
  const out = [...own, ...shared];
  return out.length ? out : images;
}

/** Stock message for the buy box. */
export function stockMessage(v: ProductVariant | null): { tone: 'success' | 'warning' | 'danger'; text: string } {
  if (!v || !v.inStock || v.availableQty <= 0) return { tone: 'danger', text: 'Currently out of stock' };
  if (v.availableQty <= 5) return { tone: 'warning', text: `Hurry, only ${v.availableQty} left` };
  return { tone: 'success', text: 'In stock' };
}
