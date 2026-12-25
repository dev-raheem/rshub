import { deliveryEstimate, type ProductCard } from '@rshub/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import type { Tx } from '../../common/prisma/prisma.service.js';

/**
 * Shared catalog contract used by every module that renders products (search, home, wishlist,
 * recommendations, AI). DO NOT change exported names/signatures without updating all callers.
 */

/** A product is publicly visible only if ACTIVE, not deleted, and its seller is APPROVED. */
export const publicProductWhere = {
  status: 'ACTIVE',
  deletedAt: null,
  seller: { status: 'APPROVED' },
} satisfies Prisma.ProductWhereInput;

export const productCardSelect = {
  id: true,
  slug: true,
  title: true,
  minPricePaise: true,
  mrpPaise: true,
  discountPercent: true,
  ratingAvg: true,
  ratingCount: true,
  totalStock: true,
  isCodAvailable: true,
  soldCount: true,
  publishedAt: true,
  createdAt: true,
  brand: { select: { id: true, name: true, slug: true, logoUrl: true } },
  images: { orderBy: { position: 'asc' }, take: 2, select: { url: true } },
  variants: {
    where: { isActive: true },
    orderBy: [{ isDefault: 'desc' }, { pricePaise: 'asc' }],
    take: 1,
    select: { id: true, pricePaise: true, mrpPaise: true },
  },
} satisfies Prisma.ProductSelect;

export type ProductCardRow = Prisma.ProductGetPayload<{ select: typeof productCardSelect }>;

export interface CardContext {
  freeShippingThresholdPaise: number;
  now?: Date;
}

/** Standard delivery promise: 3 days for orders placed now (configurable later per pincode). */
export const DEFAULT_DELIVERY_DAYS = 3;

export function toProductCard(p: ProductCardRow, ctx: CardContext): ProductCard {
  const v = p.variants[0];
  const price = v?.pricePaise ?? p.minPricePaise;
  const mrp = Math.max(v?.mrpPaise ?? p.mrpPaise, price);
  const discount = mrp > price ? Math.floor(((mrp - price) / mrp) * 100) : 0;
  const now = ctx.now ?? new Date();
  const badges: string[] = [];
  if (p.soldCount >= 50) badges.push('Bestseller');
  if (discount >= 40) badges.push('Hot Deal');
  const published = p.publishedAt ?? p.createdAt;
  if (now.getTime() - published.getTime() < 14 * 86_400_000) badges.push('New');
  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    brand: p.brand ? { id: p.brand.id, name: p.brand.name, slug: p.brand.slug, logoUrl: p.brand.logoUrl } : null,
    imageUrl: p.images[0]?.url ?? null,
    hoverImageUrl: p.images[1]?.url ?? null,
    pricePaise: price,
    mrpPaise: mrp,
    discountPercent: discount,
    ratingAvg: Math.round(p.ratingAvg * 10) / 10,
    ratingCount: p.ratingCount,
    inStock: p.totalStock > 0,
    isCodAvailable: p.isCodAvailable,
    freeDelivery: price >= ctx.freeShippingThresholdPaise,
    deliveryEstimate: deliveryEstimate(DEFAULT_DELIVERY_DAYS, now).label,
    defaultVariantId: v?.id ?? '',
    badges,
  };
}

/**
 * Recompute the denormalised listing fields on Product (minPricePaise, mrpPaise, discountPercent,
 * totalStock) from its active variants. Call after creating/updating variants or prices.
 */
export async function recomputeProductDenorm(tx: Tx, productId: string): Promise<void> {
  const variants = await tx.productVariant.findMany({
    where: { productId, isActive: true },
    select: { pricePaise: true, mrpPaise: true, isDefault: true, inventory: { select: { stock: true } } },
    orderBy: [{ isDefault: 'desc' }, { pricePaise: 'asc' }],
  });
  if (variants.length === 0) {
    await tx.product.update({ where: { id: productId }, data: { minPricePaise: 0, mrpPaise: 0, discountPercent: 0, totalStock: 0 } });
    return;
  }
  const cheapest = variants.reduce((a, b) => (b.pricePaise < a.pricePaise ? b : a));
  const mrp = Math.max(cheapest.mrpPaise, cheapest.pricePaise);
  await tx.product.update({
    where: { id: productId },
    data: {
      minPricePaise: cheapest.pricePaise,
      mrpPaise: mrp,
      discountPercent: mrp > cheapest.pricePaise ? Math.floor(((mrp - cheapest.pricePaise) / mrp) * 100) : 0,
      totalStock: variants.reduce((s, v) => s + (v.inventory?.stock ?? 0), 0),
    },
  });
}
