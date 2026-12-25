import type { SpecGroup } from '@rshub/shared';
import type { SeedVariant } from '../types.js';

/** Rupees → integer paise (authoring helper; every stored amount is paise). */
export const rs = (rupees: number): number => Math.round(rupees * 100);

export const APPAREL_SIZES = ['S', 'M', 'L', 'XL', 'XXL'] as const;
export const SHOE_SIZES = ['UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10', 'UK 11'] as const;
/** Typical stock spread across S…XXL (more in the middle sizes). */
export const APPAREL_STOCK = [8, 18, 22, 14, 6] as const;
export const SHOE_STOCK = [5, 10, 14, 12, 8, 4] as const;

export function paragraphs(...parts: string[]): string {
  return parts.map((p) => p.replace(/\s+/g, ' ').trim()).join('\n\n');
}

export function specs(groups: Record<string, Record<string, string>>): SpecGroup[] {
  return Object.entries(groups).map(([group, items]) => ({
    group,
    items: Object.entries(items).map(([label, value]) => ({ label, value })),
  }));
}

export interface Colour {
  name: string;
  hex: string;
  code: string;
}

/** One variant per size (optionally of a single colour). */
export function sizeVariants(opts: {
  sku: string;
  sizes: readonly string[];
  pricePaise: number;
  mrpPaise: number;
  stock: readonly number[] | number;
  weightGrams: number;
  colour?: Colour;
}): SeedVariant[] {
  return opts.sizes.map((size, i) => ({
    sku: `${opts.sku}-${opts.colour ? `${opts.colour.code}-` : ''}${size.replace(/\s+/g, '')}`.toUpperCase(),
    title: opts.colour ? `${opts.colour.name} · ${size}` : size,
    size,
    ...(opts.colour ? { color: opts.colour.name, colorHex: opts.colour.hex } : {}),
    pricePaise: opts.pricePaise,
    mrpPaise: opts.mrpPaise,
    stock: typeof opts.stock === 'number' ? opts.stock : (opts.stock[i] ?? 0),
    weightGrams: opts.weightGrams,
  }));
}

/** Colour × size matrix; `stockScale` multiplies the per-size stock for each colour. */
export function colourSizeVariants(opts: {
  sku: string;
  colours: readonly Colour[];
  sizes: readonly string[];
  pricePaise: number;
  mrpPaise: number;
  stock: readonly number[];
  stockScale?: readonly number[];
  weightGrams: number;
}): SeedVariant[] {
  return opts.colours.flatMap((colour, ci) =>
    sizeVariants({
      sku: opts.sku,
      sizes: opts.sizes,
      pricePaise: opts.pricePaise,
      mrpPaise: opts.mrpPaise,
      stock: opts.stock.map((s) => Math.round(s * (opts.stockScale?.[ci] ?? 1))),
      weightGrams: opts.weightGrams,
      colour,
    }),
  );
}

/** One variant per colour. */
export function colourVariants(opts: {
  sku: string;
  colours: readonly Colour[];
  pricePaise: number;
  mrpPaise: number;
  stock: readonly number[] | number;
  weightGrams: number;
  attributes?: Record<string, string>;
}): SeedVariant[] {
  return opts.colours.map((colour, i) => ({
    sku: `${opts.sku}-${colour.code}`.toUpperCase(),
    title: colour.name,
    color: colour.name,
    colorHex: colour.hex,
    ...(opts.attributes ? { attributes: opts.attributes } : {}),
    pricePaise: opts.pricePaise,
    mrpPaise: opts.mrpPaise,
    stock: typeof opts.stock === 'number' ? opts.stock : (opts.stock[i] ?? 0),
    weightGrams: opts.weightGrams,
  }));
}

export function single(sku: string, pricePaise: number, mrpPaise: number, stock: number, weightGrams: number, extra: Partial<SeedVariant> = {}): SeedVariant[] {
  return [{ sku: sku.toUpperCase(), pricePaise, mrpPaise, stock, weightGrams, ...extra }];
}
