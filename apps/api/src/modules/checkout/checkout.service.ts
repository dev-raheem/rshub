import { Injectable } from '@nestjs/common';
import {
  deliveryEstimate,
  formatINR,
  LIMITS,
  type CheckoutQuote,
  type checkoutQuoteSchema,
  type PlaceOrderInput,
  type PlaceOrderResponse,
} from '@rshub/shared';
import type { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { AppException, ErrorCode } from '../../common/errors/app-exception.js';
import { Prisma, PrismaService, type Tx } from '../../common/prisma/prisma.service.js';
import { SettingsService } from '../../common/settings/settings.service.js';
import { DEFAULT_DELIVERY_DAYS } from '../catalog/product-card.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { OrderStateService, type StatusChange } from '../order-state/order-state.service.js';
import { PricingContextService, type PricedCart } from '../pricing/pricing-context.service.js';
import { incrementSoldCount, isUniqueViolation, ORDER_TX } from '../orders/order-tx.js';
import { toAddressSnapshot } from '../orders/order-view.js';
import { OrderErrorCode } from '../payments/payment-errors.js';
import { PaymentsService } from '../payments/payments.service.js';
import { formatOrderNumber, istDayKey } from './order-number.js';

export type CheckoutQuoteInput = z.infer<typeof checkoutQuoteSchema>;

/** Idempotency-Key header: 8–100 visible ASCII characters (UUIDs, ULIDs, random tokens…). */
const IDEMPOTENCY_KEY_RE = /^[\x21-\x7E]{8,100}$/;

export function parseIdempotencyKey(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const key = value?.trim();
  if (!key || !IDEMPOTENCY_KEY_RE.test(key)) {
    throw AppException.badRequest(
      'An Idempotency-Key header (8–100 characters, no spaces) is required to place an order.',
      OrderErrorCode.IDEMPOTENCY_KEY_INVALID,
    );
  }
  return key;
}

/** Details attached to 409 OUT_OF_STOCK so the client can highlight the offending cart lines. */
export interface OutOfStockLine {
  variantId: string;
  title: string;
  requestedQty: number;
  availableQty: number;
}

const INVALID_COUPON_MESSAGE = 'Invalid coupon code';

function couponBlock(code: string | null | undefined, priced: PricedCart): CheckoutQuote['coupon'] {
  if (!code) return null;
  const result = priced.pricing.coupon;
  if (priced.couponNotFound || !result) return { code, applied: false, discountPaise: 0, message: INVALID_COUPON_MESSAGE };
  if (!result.ok) return { code: result.code, applied: false, discountPaise: 0, message: result.message };
  const discount = priced.pricing.summary.couponDiscountPaise;
  return {
    code: result.code,
    applied: true,
    discountPaise: discount,
    message: result.freeShipping ? 'Coupon applied: free delivery on this order.' : `Coupon applied: you save ${formatINR(discount)}.`,
  };
}

/**
 * Checkout: live quotes and order placement. Prices, stock, coupon and COD eligibility are always
 * recomputed on the server (PricingContextService); nothing the client sends about money is trusted.
 */
@Injectable()
export class CheckoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingContextService,
    private readonly inventory: InventoryService,
    private readonly orderState: OrderStateService,
    private readonly settings: SettingsService,
    private readonly payments: PaymentsService,
  ) {}

  // ── quote ──────────────────────────────────────────────────────────────────

  async quote(user: AuthUser, input: CheckoutQuoteInput): Promise<CheckoutQuote> {
    const cart = await this.loadCart(user.id);
    const address = input.addressId
      ? await this.ownAddress(user.id, input.addressId)
      : await this.prisma.address.findFirst({
          where: { userId: user.id, deletedAt: null },
          orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
          select: { id: true, state: true },
        });
    const code = input.couponCode === undefined ? cart.couponCode : input.couponCode;
    const priced = await this.pricing.price(cart.lines, {
      userId: user.id,
      couponCode: code,
      deliveryStateCode: address?.state ?? null,
      paymentMethod: input.paymentMethod ?? null,
    });
    return {
      summary: priced.pricing.summary,
      coupon: couponBlock(code, priced),
      codAllowed: priced.pricing.codAllowed,
      codUnavailableReason: priced.pricing.codUnavailableReason,
      razorpayEnabled: await this.payments.razorpayEnabled(),
      deliveryEstimate: deliveryEstimate(DEFAULT_DELIVERY_DAYS).label,
      warnings: priced.warnings,
    };
  }

  // ── place order ────────────────────────────────────────────────────────────

  /**
   * POST /orders. Idempotent per (user, Idempotency-Key): a retry — sequential or concurrent —
   * returns the order created by the first request (`replayed: true`).
   */
  async placeOrder(user: AuthUser, input: PlaceOrderInput, rawKey: string | string[] | undefined): Promise<{ response: PlaceOrderResponse; replayed: boolean }> {
    const key = parseIdempotencyKey(rawKey);
    const existing = await this.findByKey(user.id, key);
    if (existing) return { response: await this.replay(existing, user), replayed: true };
    try {
      return { response: await this.createOrder(user, input, key), replayed: false };
    } catch (err) {
      // A concurrent request with the same key may have won: either our insert hit the
      // (userId, idempotencyKey) unique constraint, or the winner committed first and emptied the cart
      // (CART_EMPTY) / took the stock. Either way the client must get the winner's order.
      if (isUniqueViolation(err) || err instanceof AppException) {
        const winner = await this.findByKey(user.id, key);
        if (winner) return { response: await this.replay(winner, user), replayed: true };
      }
      throw err;
    }
  }

  private async createOrder(user: AuthUser, input: PlaceOrderInput, key: string): Promise<PlaceOrderResponse> {
    const cart = await this.loadCart(user.id);
    const address = await this.prisma.address.findFirst({ where: { id: input.addressId, userId: user.id, deletedAt: null } });
    if (!address) throw AppException.notFound('Address');

    const code = input.couponCode === undefined ? cart.couponCode : input.couponCode;
    const priced = await this.pricing.price(cart.lines, {
      userId: user.id,
      couponCode: code,
      deliveryStateCode: address.state,
      paymentMethod: input.paymentMethod,
    });

    // 1. every cart line must be purchasable in full
    const short = priced.lines.filter((l) => !l.available || l.quantity < l.requestedQty);
    if (short.length > 0) throw this.outOfStock(short.map((l) => ({ variantId: l.variantId, title: l.title, requestedQty: l.requestedQty, availableQty: l.available ? l.quantity : 0 })));

    // 2. a coupon in play must apply
    let couponApplied = false;
    if (code) {
      const r = priced.pricing.coupon;
      if (priced.couponNotFound || !r || !priced.coupon) throw AppException.unprocessable(INVALID_COUPON_MESSAGE, ErrorCode.COUPON_INVALID, { code });
      if (!r.ok) throw AppException.unprocessable(r.message, ErrorCode.COUPON_INVALID, { code: r.code, reason: r.reason });
      couponApplied = true;
    }

    // 3. payment method
    const summary = priced.pricing.summary;
    if (input.paymentMethod === 'COD') {
      if (!priced.pricing.codAllowed) {
        throw AppException.unprocessable(priced.pricing.codUnavailableReason ?? 'Cash on Delivery is not available for this order.', ErrorCode.COD_UNAVAILABLE);
      }
    } else {
      await this.payments.assertRazorpayAvailable();
      if (summary.totalPaise < 100) {
        throw AppException.unprocessable('Online payment needs an order total of at least ₹1. Please choose Cash on Delivery.', OrderErrorCode.PAYMENT_METHOD_UNAVAILABLE);
      }
    }

    // 4. the customer must have seen this total
    if (input.expectedTotalPaise !== undefined && input.expectedTotalPaise !== summary.totalPaise) {
      throw AppException.conflict(
        `Your order total has changed to ${formatINR(summary.totalPaise)}. Please review your order and try again.`,
        ErrorCode.PRICE_CHANGED,
        { expectedTotalPaise: input.expectedTotalPaise, totalPaise: summary.totalPaise, summary, coupon: couponBlock(code, priced), warnings: priced.warnings },
      );
    }

    const loadedByVariant = new Map(priced.lines.map((l) => [l.variantId, l]));
    const lines = priced.pricing.lines.map((pl) => ({ pl, l: loadedByVariant.get(pl.key)! }));
    if (lines.length === 0) throw AppException.badRequest('Your cart is empty.', ErrorCode.CART_EMPTY);

    // Taken outside the placement transaction so the per-day counter row isn't locked for the whole
    // placement (which would serialise every checkout); a rolled-back placement leaves a harmless gap.
    const orderNumber = await this.nextOrderNumber();
    const provider = (await this.settings.get('shipping.provider')) === 'SHIPROCKET' ? 'SHIPROCKET' : 'MANUAL';
    const isCod = input.paymentMethod === 'COD';
    const now = new Date();

    let result: { orderId: string; change: StatusChange | null };
    try {
      result = await this.prisma.$transaction(async (tx) => {
        const order = await tx.order.create({
          data: {
            orderNumber,
            userId: user.id,
            status: 'PENDING_PAYMENT',
            paymentMethod: input.paymentMethod,
            paymentStatus: 'PENDING',
            idempotencyKey: key,
            shippingAddress: toAddressSnapshot(address) as unknown as Prisma.InputJsonObject,
            deliveryState: address.state,
            itemsMrpPaise: summary.itemsMrpPaise,
            itemsTotalPaise: summary.itemsTotalPaise,
            productDiscountPaise: summary.productDiscountPaise,
            couponDiscountPaise: summary.couponDiscountPaise,
            shippingPaise: summary.shippingPaise,
            codFeePaise: summary.codFeePaise,
            taxIncludedPaise: summary.taxIncludedPaise,
            totalPaise: summary.totalPaise,
            couponId: couponApplied ? priced.coupon!.id : null,
            couponCode: couponApplied ? priced.coupon!.code : null,
            notes: input.notes || null,
            placedAt: now,
            expiresAt: isCod ? null : new Date(now.getTime() + LIMITS.paymentTimeoutMinutes * 60_000),
          },
          select: { id: true },
        });

        // one package (shipment) per seller
        const shipmentBySeller = new Map<string, string>();
        for (const sellerId of new Set(lines.map((x) => x.l.sellerId))) {
          const s = await tx.shipment.create({ data: { orderId: order.id, sellerId, status: 'PENDING_PAYMENT', provider }, select: { id: true } });
          shipmentBySeller.set(sellerId, s.id);
        }
        for (const { pl, l } of lines) {
          await tx.orderItem.create({
            data: {
              orderId: order.id,
              shipmentId: shipmentBySeller.get(l.sellerId)!,
              productId: l.productId,
              variantId: l.variantId,
              sellerId: l.sellerId,
              title: l.title,
              variantTitle: l.variantTitle,
              imageUrl: l.imageUrl,
              sku: l.sku,
              categoryId: l.categoryId,
              quantity: pl.quantity,
              unitPricePaise: pl.unitPricePaise,
              unitMrpPaise: pl.unitMrpPaise,
              lineTotalPaise: pl.lineTotalPaise,
              couponDiscountPaise: pl.couponDiscountPaise,
              netPaise: pl.netPaise,
              taxablePaise: pl.gst.taxablePaise,
              gstRateBps: pl.gstRateBps,
              cgstPaise: pl.gst.cgstPaise,
              sgstPaise: pl.gst.sgstPaise,
              igstPaise: pl.gst.igstPaise,
              hsnCode: l.hsnCode,
              status: 'PENDING_PAYMENT',
              isReturnable: l.isReturnable,
              returnWindowDays: l.returnWindowDays,
            },
          });
        }

        // atomic conditional decrement; a concurrent buyer of the last unit makes this throw OUT_OF_STOCK
        await this.inventory.reserve(tx, lines.map(({ pl }) => ({ variantId: pl.key, quantity: pl.quantity })), order.id, user.id);

        if (couponApplied) await this.redeemCoupon(tx, priced.coupon!.id, user.id, order.id, summary.couponDiscountPaise);

        // Consume the cart lines. A concurrent placement from the same cart (double submit with a fresh
        // Idempotency-Key) blocks on these row locks and then finds them gone: it must not create a
        // second order from the same cart, so the whole placement rolls back.
        const consumed = await tx.cartItem.deleteMany({ where: { cartId: cart.id, variantId: { in: lines.map(({ pl }) => pl.key) } } });
        if (consumed.count !== lines.length) {
          throw AppException.conflict('Your cart changed while placing the order. Please review your cart and try again.', OrderErrorCode.CART_CHANGED);
        }
        if (couponApplied && cart.couponCode) await tx.cart.update({ where: { id: cart.id }, data: { couponCode: null } });

        if (isCod) {
          await tx.payment.create({ data: { orderId: order.id, provider: 'COD', status: 'PENDING', amountPaise: summary.totalPaise, method: 'cod' } });
          const change = await this.orderState.confirmOrder(tx, order.id);
          await incrementSoldCount(tx, order.id);
          return { orderId: order.id, change };
        }
        await tx.payment.create({ data: { orderId: order.id, provider: 'RAZORPAY', status: 'CREATED', amountPaise: summary.totalPaise } });
        return { orderId: order.id, change: null };
      }, ORDER_TX);
    } catch (err) {
      if (err instanceof AppException && err.code === ErrorCode.OUT_OF_STOCK) {
        const d = (err.details ?? {}) as { variantId?: string; requested?: number; available?: number };
        const l = d.variantId ? loadedByVariant.get(d.variantId) : undefined;
        throw this.outOfStock([{ variantId: d.variantId ?? '', title: l?.title ?? 'An item', requestedQty: d.requested ?? 0, availableQty: d.available ?? 0 }]);
      }
      throw err;
    }

    if (result.change) await this.orderState.publish(result.change);
    // RAZORPAY: create the Razorpay order now (outside the DB transaction); on gateway failure the order
    // stays PENDING_PAYMENT with `payment: null` and the client retries via POST /orders/:id/pay.
    return this.payments.buildPlaceOrderResponse(result.orderId, user, { throwOnGatewayError: false });
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  private async loadCart(userId: string): Promise<{ id: string; couponCode: string | null; lines: { variantId: string; quantity: number; cartItemId: string }[] }> {
    const cart = await this.prisma.cart.findUnique({
      where: { userId },
      select: {
        id: true,
        couponCode: true,
        items: { orderBy: [{ addedAt: 'asc' }, { id: 'asc' }], select: { id: true, variantId: true, quantity: true } },
      },
    });
    if (!cart || cart.items.length === 0) throw AppException.badRequest('Your cart is empty.', ErrorCode.CART_EMPTY);
    return { id: cart.id, couponCode: cart.couponCode, lines: cart.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity, cartItemId: i.id })) };
  }

  private async ownAddress(userId: string, addressId: string) {
    const address = await this.prisma.address.findFirst({ where: { id: addressId, userId, deletedAt: null }, select: { id: true, state: true } });
    if (!address) throw AppException.notFound('Address');
    return address;
  }

  private findByKey(userId: string, idempotencyKey: string): Promise<{ id: string } | null> {
    return this.prisma.order.findUnique({ where: { userId_idempotencyKey: { userId, idempotencyKey } }, select: { id: true } });
  }

  private replay(order: { id: string }, user: AuthUser): Promise<PlaceOrderResponse> {
    return this.payments.buildPlaceOrderResponse(order.id, user, { throwOnGatewayError: false });
  }

  private outOfStock(lines: OutOfStockLine[]): AppException {
    return AppException.conflict('Some items in your cart are out of stock or have fewer units left. Please review your cart.', ErrorCode.OUT_OF_STOCK, { lines });
  }

  /** Atomic per-IST-day sequence: INSERT … ON CONFLICT DO UPDATE takes a row lock, so numbers never repeat. */
  private async nextOrderNumber(): Promise<string> {
    const day = istDayKey();
    const rows = await this.prisma.$queryRaw<{ seq: number }[]>`
      INSERT INTO "OrderSequence" ("day", "next") VALUES (${day}, 2)
      ON CONFLICT ("day") DO UPDATE SET "next" = "OrderSequence"."next" + 1
      RETURNING ("next" - 1)::int AS "seq"`;
    return formatOrderNumber(day, Number(rows[0]!.seq));
  }

  /**
   * Redeem a coupon inside the placement transaction. The conditional UPDATE enforces the global usage
   * limit atomically and row-locks the coupon, which also serialises the per-user limit check below
   * (a concurrent redemption by the same user is committed — and visible — before we count).
   */
  private async redeemCoupon(tx: Tx, couponId: string, userId: string, orderId: string, discountPaise: number): Promise<void> {
    const updated = await tx.$executeRaw`
      UPDATE "Coupon" SET "usedCount" = "usedCount" + 1, "updatedAt" = now()
      WHERE "id" = ${couponId} AND ("usageLimit" IS NULL OR "usedCount" < "usageLimit")`;
    if (updated === 0) throw AppException.unprocessable('This coupon has reached its usage limit.', ErrorCode.COUPON_INVALID, { reason: 'USAGE_LIMIT_REACHED' });
    const coupon = await tx.coupon.findUniqueOrThrow({ where: { id: couponId }, select: { usagePerUser: true } });
    const mine = await tx.couponRedemption.count({ where: { couponId, userId } });
    if (mine >= coupon.usagePerUser) {
      throw AppException.unprocessable('You have already used this coupon.', ErrorCode.COUPON_INVALID, { reason: 'USER_LIMIT_REACHED' });
    }
    await tx.couponRedemption.create({ data: { couponId, userId, orderId, discountPaise } });
  }
}

