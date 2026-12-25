import type { Tx } from '../../common/prisma/prisma.service.js';

export interface RatingRecompute {
  productId: string;
  sellerId: string;
  productRatingAvg: number;
  productRatingCount: number;
  sellerRatingAvg: number | null;
}

/**
 * Recompute Product.ratingAvg / ratingCount from the product's APPROVED reviews and
 * Seller.ratingAvg as the mean rating of all APPROVED reviews across the seller's products.
 * Must run inside the transaction that changed a review's status. The product row and then the
 * seller row are locked (always in that order) so concurrent moderations serialise per product and
 * never leave a stale average behind.
 */
export async function recomputeRatings(tx: Tx, productId: string): Promise<RatingRecompute | null> {
  const locked = await tx.$queryRaw<{ sellerId: string }[]>`SELECT "sellerId" FROM "Product" WHERE id = ${productId} FOR UPDATE`;
  const sellerId = locked[0]?.sellerId;
  if (!sellerId) return null;
  await tx.$queryRaw`SELECT id FROM "Seller" WHERE id = ${sellerId} FOR UPDATE`;

  const product = await tx.review.aggregate({
    where: { productId, status: 'APPROVED' },
    _avg: { rating: true },
    _count: { _all: true },
  });
  const productRatingAvg = product._avg.rating ?? 0;
  const productRatingCount = product._count._all;
  await tx.product.update({ where: { id: productId }, data: { ratingAvg: productRatingAvg, ratingCount: productRatingCount } });

  const seller = await tx.review.aggregate({ where: { status: 'APPROVED', product: { sellerId } }, _avg: { rating: true } });
  const sellerRatingAvg = seller._avg.rating ?? null;
  await tx.seller.update({ where: { id: sellerId }, data: { ratingAvg: sellerRatingAvg } });

  return { productId, sellerId, productRatingAvg, productRatingCount, sellerRatingAvg };
}
