import { Injectable } from '@nestjs/common';
import { LIMITS, type CartView } from '@rshub/shared';
import { AppException, ErrorCode } from '../../common/errors/app-exception.js';
import { Prisma, PrismaService, type Tx } from '../../common/prisma/prisma.service.js';
import { publicProductWhere } from '../catalog/product-card.js';
import { PricingContextService, type RequestedLine } from '../pricing/pricing-context.service.js';
import {
  buildCartView,
  INVALID_COUPON_MESSAGE,
  mergeRequestedLines,
  quantityCapWarning,
  type RequestedQty,
} from './cart-view.js';
import { CartErrorCode } from './cart.errors.js';

export interface CartRef {
  id: string;
  couponCode: string | null;
}

export interface CartMutationResult {
  /** extra customer-facing warnings (quantity capped, items skipped) to show with the next CartView */
  warnings: string[];
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

/**
 * Persistent customer cart. Every read is re-priced live through PricingContextService, so the cart
 * never stores prices. Mutations that depend on the current lines lock the Cart row
 * (`UPDATE "Cart" … WHERE id = $1`) so concurrent requests for the same user serialise, and the
 * unique (cartId, variantId) constraint is the final backstop against duplicate lines.
 */
@Injectable()
export class CartService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingContextService,
  ) {}

  // ── cart row ─────────────────────────────────────────────────────────────

  /** Find the user's cart or lazily create it (safe under concurrent first requests). */
  async ensureCart(userId: string): Promise<CartRef> {
    const select = { id: true, couponCode: true } as const;
    const existing = await this.prisma.cart.findUnique({ where: { userId }, select });
    if (existing) return existing;
    try {
      return await this.prisma.cart.create({ data: { userId }, select });
    } catch (err) {
      if (isUniqueViolation(err))
        return this.prisma.cart.findUniqueOrThrow({ where: { userId }, select });
      throw err;
    }
  }

  /** Row-lock the cart for the rest of the transaction (and bump updatedAt for abandoned-cart reporting). */
  private async lockCart(tx: Tx, cartId: string): Promise<void> {
    await tx.$executeRaw`UPDATE "Cart" SET "updatedAt" = now() WHERE "id" = ${cartId}`;
  }

  // ── reads ────────────────────────────────────────────────────────────────

  private async requestedLines(cartId: string): Promise<RequestedLine[]> {
    const rows = await this.prisma.cartItem.findMany({
      where: { cartId },
      orderBy: [{ addedAt: 'desc' }, { id: 'asc' }],
      select: { id: true, variantId: true, quantity: true },
    });
    return rows.map((r) => ({ variantId: r.variantId, quantity: r.quantity, cartItemId: r.id }));
  }

  /** The live-priced CartView for a signed-in user. */
  async view(userId: string, extraWarnings: readonly string[] = []): Promise<CartView> {
    const cart = await this.ensureCart(userId);
    const lines = await this.requestedLines(cart.id);
    const priced = await this.pricing.price(lines, { userId, couponCode: cart.couponCode });
    return buildCartView(cart.id, priced, cart.couponCode, extraWarnings);
  }

  /** Header badge: total units across all stored lines. */
  async count(userId: string): Promise<number> {
    const agg = await this.prisma.cartItem.aggregate({
      where: { cart: { userId } },
      _sum: { quantity: true },
    });
    return agg._sum.quantity ?? 0;
  }

  /** Price an unsaved guest cart (no user, so per-user coupon limits / first-order checks don't apply). */
  async preview(items: readonly RequestedQty[], couponCode?: string | null): Promise<CartView> {
    const code = couponCode?.trim().toUpperCase() || null;
    const priced = await this.pricing.price(mergeRequestedLines(items), {
      userId: null,
      couponCode: code,
    });
    // Anyone can call this endpoint with arbitrary variant ids, so never echo the title, price or
    // images of a product that is not public (draft, under review, archived, seller suspended).
    // Such lines are dropped like vanished variants, with a generic warning instead of the title.
    const hidden = priced.lines.filter((l) => l.unavailableReason === 'INACTIVE');
    if (hidden.length === 0) return buildCartView('guest', priced, code);
    const lines = priced.lines.filter((l) => l.unavailableReason !== 'INACTIVE');
    const shownTitles = new Set(lines.filter((l) => !l.available).map((l) => l.title));
    const hiddenWarnings = new Set(
      hidden
        .filter((l) => !shownTitles.has(l.title))
        .map((l) => `"${l.title}" is currently unavailable and was not included in your total.`),
    );
    return buildCartView(
      'guest',
      { ...priced, lines, warnings: priced.warnings.filter((w) => !hiddenWarnings.has(w)) },
      code,
      [`${hidden.length} item(s) in your cart are no longer available and were removed.`],
    );
  }

  // ── line mutations ───────────────────────────────────────────────────────

  /**
   * Add `quantity` units of a variant inside the caller's transaction (increments an existing line).
   * The final quantity is capped at min(LIMITS.maxQtyPerLine, stock).
   * Throws 404 for unknown / inactive / non-public variants, 409 OUT_OF_STOCK when stock is zero and
   * 422 CART_LIMIT_REACHED when a new line would exceed LIMITS.maxCartLines.
   */
  async addInTx(
    tx: Tx,
    cartId: string,
    variantId: string,
    quantity: number,
  ): Promise<CartMutationResult> {
    const variant = await tx.productVariant.findFirst({
      where: { id: variantId, isActive: true, product: publicProductWhere },
      select: {
        id: true,
        product: { select: { title: true } },
        inventory: { select: { stock: true } },
      },
    });
    if (!variant) throw AppException.notFound('Product');
    const stock = Math.max(0, variant.inventory?.stock ?? 0);
    if (stock === 0) {
      throw AppException.conflict(
        `"${variant.product.title}" is out of stock.`,
        ErrorCode.OUT_OF_STOCK,
        { variantId, available: 0 },
      );
    }

    await this.lockCart(tx, cartId);
    const existing = await tx.cartItem.findUnique({
      where: { cartId_variantId: { cartId, variantId } },
      select: { id: true, quantity: true },
    });
    const cap = Math.min(LIMITS.maxQtyPerLine, stock);
    const desired = (existing?.quantity ?? 0) + quantity;
    const finalQty = Math.min(desired, cap);
    if (existing) {
      await tx.cartItem.update({ where: { id: existing.id }, data: { quantity: finalQty } });
    } else {
      const lines = await tx.cartItem.count({ where: { cartId } });
      if (lines >= LIMITS.maxCartLines) {
        throw AppException.unprocessable(
          `Your cart can hold up to ${LIMITS.maxCartLines} different items. Remove something to add more.`,
          CartErrorCode.CART_LIMIT_REACHED,
        );
      }
      await tx.cartItem.create({ data: { cartId, variantId, quantity: finalQty } });
    }
    return {
      warnings: desired > finalQty ? [quantityCapWarning(variant.product.title, cap, stock)] : [],
    };
  }

  async addItem(userId: string, variantId: string, quantity: number): Promise<CartView> {
    const cart = await this.ensureCart(userId);
    const result = await this.prisma.$transaction((tx) =>
      this.addInTx(tx, cart.id, variantId, quantity),
    );
    return this.view(userId, result.warnings);
  }

  /** Set a line's quantity (ownership enforced: other users' lines are 404). */
  async updateItem(userId: string, itemId: string, quantity: number): Promise<CartView> {
    const item = await this.prisma.cartItem.findFirst({
      where: { id: itemId, cart: { userId } },
      select: {
        id: true,
        variantId: true,
        variant: {
          select: {
            isActive: true,
            inventory: { select: { stock: true } },
            product: {
              select: {
                title: true,
                status: true,
                deletedAt: true,
                seller: { select: { status: true } },
              },
            },
          },
        },
      },
    });
    if (!item) throw AppException.notFound('Cart item');
    const { variant } = item;
    const visible =
      variant.isActive &&
      variant.product.status === 'ACTIVE' &&
      !variant.product.deletedAt &&
      variant.product.seller.status === 'APPROVED';
    if (!visible) {
      throw AppException.conflict(
        `"${variant.product.title}" is no longer available.`,
        CartErrorCode.ITEM_UNAVAILABLE,
        { variantId: item.variantId },
      );
    }
    const stock = Math.max(0, variant.inventory?.stock ?? 0);
    if (stock === 0) {
      throw AppException.conflict(
        `"${variant.product.title}" is out of stock.`,
        ErrorCode.OUT_OF_STOCK,
        { variantId: item.variantId, available: 0 },
      );
    }
    const cap = Math.min(LIMITS.maxQtyPerLine, stock);
    const finalQty = Math.min(quantity, cap);
    // scoped by cart owner again so a concurrent ownership change can never write to another cart
    const res = await this.prisma.cartItem.updateMany({
      where: { id: item.id, cart: { userId } },
      data: { quantity: finalQty },
    });
    if (res.count === 0) throw AppException.notFound('Cart item');
    return this.view(
      userId,
      quantity > finalQty ? [quantityCapWarning(variant.product.title, cap, stock)] : [],
    );
  }

  async removeItem(userId: string, itemId: string): Promise<CartView> {
    const res = await this.prisma.cartItem.deleteMany({ where: { id: itemId, cart: { userId } } });
    if (res.count === 0) throw AppException.notFound('Cart item');
    return this.view(userId);
  }

  /** Remove every line and the applied coupon. */
  async clear(userId: string): Promise<CartView> {
    await this.prisma.$transaction([
      this.prisma.cartItem.deleteMany({ where: { cart: { userId } } }),
      this.prisma.cart.updateMany({ where: { userId }, data: { couponCode: null } }),
    ]);
    return this.view(userId);
  }

  /**
   * Merge a guest (localStorage) cart at sign-in: quantities are summed with existing lines and capped
   * at min(max per line, stock); unavailable / unknown variants are skipped; new lines stop at
   * LIMITS.maxCartLines. Not idempotent by design — clients clear the guest cart after success.
   */
  async merge(userId: string, items: readonly RequestedQty[]): Promise<CartView> {
    const wanted = mergeRequestedLines(items);
    if (wanted.length === 0) return this.view(userId);
    const cart = await this.ensureCart(userId);

    const warnings = await this.prisma.$transaction(async (tx) => {
      const variants = await tx.productVariant.findMany({
        where: {
          id: { in: wanted.map((w) => w.variantId) },
          isActive: true,
          product: publicProductWhere,
        },
        select: {
          id: true,
          product: { select: { title: true } },
          inventory: { select: { stock: true } },
        },
      });
      const byId = new Map(variants.map((v) => [v.id, v]));
      await this.lockCart(tx, cart.id);
      const existing = await tx.cartItem.findMany({
        where: { cartId: cart.id },
        select: { id: true, variantId: true, quantity: true },
      });
      const existingByVariant = new Map(existing.map((e) => [e.variantId, e]));
      let lineCount = existing.length;
      let unavailable = 0;
      let overLimit = 0;
      const out: string[] = [];

      for (const w of wanted) {
        const v = byId.get(w.variantId);
        const stock = Math.max(0, v?.inventory?.stock ?? 0);
        if (!v || stock === 0) {
          unavailable += 1;
          continue;
        }
        const cap = Math.min(LIMITS.maxQtyPerLine, stock);
        const current = existingByVariant.get(w.variantId);
        const desired = (current?.quantity ?? 0) + w.quantity;
        const finalQty = Math.min(desired, cap);
        if (current) {
          if (finalQty !== current.quantity)
            await tx.cartItem.update({ where: { id: current.id }, data: { quantity: finalQty } });
        } else {
          if (lineCount >= LIMITS.maxCartLines) {
            overLimit += 1;
            continue;
          }
          await tx.cartItem.create({
            data: { cartId: cart.id, variantId: w.variantId, quantity: finalQty },
          });
          lineCount += 1;
        }
        if (desired > finalQty) out.push(quantityCapWarning(v.product.title, cap, stock));
      }
      if (unavailable > 0)
        out.push(
          `${unavailable} item(s) from your previous cart are no longer available and were not added.`,
        );
      if (overLimit > 0)
        out.push(
          `Your cart is full (${LIMITS.maxCartLines} items), so ${overLimit} item(s) were not added.`,
        );
      return out;
    });
    return this.view(userId, warnings);
  }

  // ── coupon ───────────────────────────────────────────────────────────────

  /**
   * Validate a coupon against the current cart via the pricing engine and store it on success.
   * Unknown codes → 422 COUPON_INVALID "Invalid coupon code"; engine rejections → 422 COUPON_INVALID
   * with the engine's message and `details.reason` (e.g. MIN_ORDER_NOT_MET, EXPIRED).
   */
  async applyCoupon(userId: string, rawCode: string): Promise<CartView> {
    const code = rawCode.trim().toUpperCase();
    const cart = await this.ensureCart(userId);
    const lines = await this.requestedLines(cart.id);
    const priced = await this.pricing.price(lines, { userId, couponCode: code });
    const result = priced.pricing.coupon;
    if (priced.couponNotFound || !result) {
      throw AppException.unprocessable(INVALID_COUPON_MESSAGE, ErrorCode.COUPON_INVALID, {
        reason: 'NOT_FOUND',
      });
    }
    if (!result.ok)
      throw AppException.unprocessable(result.message, ErrorCode.COUPON_INVALID, {
        reason: result.reason,
      });
    await this.prisma.cart.update({ where: { id: cart.id }, data: { couponCode: result.code } });
    return buildCartView(cart.id, priced, result.code);
  }

  async removeCoupon(userId: string): Promise<CartView> {
    await this.prisma.cart.updateMany({ where: { userId }, data: { couponCode: null } });
    return this.view(userId);
  }
}
