import { Injectable } from '@nestjs/common';
import type { CartView, Paginated, ProductCard } from '@rshub/shared';
import { AppException, ErrorCode } from '../../common/errors/app-exception.js';
import { paginated, skipTake, type PageQuery } from '../../common/http/pagination.js';
import { Prisma, PrismaService } from '../../common/prisma/prisma.service.js';
import { SettingsService } from '../../common/settings/settings.service.js';
import { CartService } from '../cart/cart.service.js';
import { productCardSelect, publicProductWhere, toProductCard } from '../catalog/product-card.js';

/** Upper bound on saved products per user (keeps GET /wishlist/ids small for heart icons). */
export const MAX_WISHLIST_ITEMS = 500;

export const WishlistErrorCode = {
  WISHLIST_LIMIT_REACHED: 'WISHLIST_LIMIT_REACHED',
} as const;

export interface WishlistMutationResult {
  productId: string;
  wishlisted: boolean;
}

/**
 * Saved products. Items whose product later becomes hidden (archived, seller suspended…) are kept
 * but not shown; they reappear automatically if the product becomes public again.
 */
@Injectable()
export class WishlistService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly cart: CartService,
  ) {}

  private async ensureWishlist(userId: string): Promise<string> {
    const existing = await this.prisma.wishlist.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (existing) return existing.id;
    try {
      return (await this.prisma.wishlist.create({ data: { userId }, select: { id: true } })).id;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return (
          await this.prisma.wishlist.findUniqueOrThrow({ where: { userId }, select: { id: true } })
        ).id;
      }
      throw err;
    }
  }

  private visibleWhere(userId: string) {
    return {
      wishlist: { userId },
      product: publicProductWhere,
    } satisfies Prisma.WishlistItemWhereInput;
  }

  async list(userId: string, q: PageQuery): Promise<Paginated<ProductCard>> {
    const where = this.visibleWhere(userId);
    const [rows, total, freeShippingThresholdPaise] = await Promise.all([
      this.prisma.wishlistItem.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { product: { select: productCardSelect } },
        ...skipTake(q),
      }),
      this.prisma.wishlistItem.count({ where }),
      this.settings.get('shipping.freeThresholdPaise'),
    ]);
    const now = new Date();
    return paginated(
      rows.map((r) => toProductCard(r.product, { freeShippingThresholdPaise, now })),
      total,
      q,
    );
  }

  /** Product ids of the user's (publicly visible) saved products, newest first. */
  async ids(userId: string): Promise<string[]> {
    const rows = await this.prisma.wishlistItem.findMany({
      where: this.visibleWhere(userId),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { productId: true },
    });
    return rows.map((r) => r.productId);
  }

  /** Idempotent: saving an already-saved product is a no-op. Only public products can be saved. */
  async add(userId: string, productId: string): Promise<WishlistMutationResult> {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, ...publicProductWhere },
      select: { id: true },
    });
    if (!product) throw AppException.notFound('Product');
    const wishlistId = await this.ensureWishlist(userId);
    const already = await this.prisma.wishlistItem.findUnique({
      where: { wishlistId_productId: { wishlistId, productId } },
      select: { id: true },
    });
    if (already) return { productId, wishlisted: true };
    const size = await this.prisma.wishlistItem.count({ where: { wishlistId } });
    if (size >= MAX_WISHLIST_ITEMS) {
      throw AppException.unprocessable(
        `Your wishlist can hold up to ${MAX_WISHLIST_ITEMS} products. Remove some to save more.`,
        WishlistErrorCode.WISHLIST_LIMIT_REACHED,
      );
    }
    // ON CONFLICT DO NOTHING — concurrent double-taps can't create duplicates or fail
    await this.prisma.wishlistItem.createMany({
      data: [{ wishlistId, productId }],
      skipDuplicates: true,
    });
    return { productId, wishlisted: true };
  }

  /** Idempotent removal (also removes saved products that are no longer public). */
  async remove(userId: string, productId: string): Promise<void> {
    await this.prisma.wishlistItem.deleteMany({ where: { productId, wishlist: { userId } } });
  }

  /**
   * Move a saved product to the cart: picks the default active variant if it is in stock, otherwise
   * the first in-stock active variant; adds 1 unit and removes the wishlist entry atomically.
   * 404 if the product isn't public or isn't in the wishlist; 409 OUT_OF_STOCK if nothing is in stock.
   */
  async moveToCart(userId: string, productId: string): Promise<CartView> {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, ...publicProductWhere },
      select: {
        id: true,
        title: true,
        variants: {
          where: { isActive: true },
          orderBy: [{ isDefault: 'desc' }, { position: 'asc' }, { pricePaise: 'asc' }],
          select: { id: true, inventory: { select: { stock: true } } },
        },
      },
    });
    if (!product) throw AppException.notFound('Product');
    const inWishlist = await this.prisma.wishlistItem.count({
      where: { productId, wishlist: { userId } },
    });
    if (inWishlist === 0) throw AppException.notFound('Wishlist item');
    const variant = product.variants.find((v) => (v.inventory?.stock ?? 0) > 0);
    if (!variant) {
      throw AppException.conflict(`"${product.title}" is out of stock.`, ErrorCode.OUT_OF_STOCK, {
        productId,
        available: 0,
      });
    }

    const cart = await this.cart.ensureCart(userId);
    const result = await this.prisma.$transaction(async (tx) => {
      // the delete is the gate: a concurrent second request finds nothing to delete and adds nothing
      const removed = await tx.wishlistItem.deleteMany({
        where: { productId, wishlist: { userId } },
      });
      if (removed.count === 0) throw AppException.notFound('Wishlist item');
      return this.cart.addInTx(tx, cart.id, variant.id, 1);
    });
    return this.cart.view(userId, result.warnings);
  }
}
