import { Prisma, type Tx } from '../../common/prisma/prisma.service.js';

/**
 * Transaction helpers shared by checkout, orders, payments and returns.
 * Lock order: the order's Shipment rows (by id), then the Order row, then the Payment row. Every
 * money/status mutation on an order takes these locks first, so concurrent cancels, captures,
 * expiries, refunds and returns serialise. Shipments come first because the fulfilment workstream
 * (seller/admin/courier status changes) locks Shipment → Order; using the same order everywhere
 * prevents deadlocks when OrderStateService updates shipment aggregates.
 */

/** Row-lock an order and its shipments (SELECT … FOR UPDATE) for the rest of the transaction. Returns false if the order doesn't exist. */
export async function lockOrder(tx: Tx, orderId: string): Promise<boolean> {
  await tx.$queryRaw`SELECT "id" FROM "Shipment" WHERE "orderId" = ${orderId} ORDER BY "id" FOR UPDATE`;
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
  return rows.length > 0;
}

/** Row-lock a payment for the rest of the transaction (take the Order lock first). */
export async function lockPayment(tx: Tx, paymentId: string): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "Payment" WHERE "id" = ${paymentId} FOR UPDATE`;
}

/** Undo an order's coupon redemption (unpaid cancellation / payment expiry). Returns true if one existed. */
export async function undoCouponRedemption(tx: Tx, orderId: string): Promise<boolean> {
  const redemption = await tx.couponRedemption.findUnique({ where: { orderId }, select: { id: true, couponId: true } });
  if (!redemption) return false;
  await tx.couponRedemption.delete({ where: { id: redemption.id } });
  await tx.$executeRaw`UPDATE "Coupon" SET "usedCount" = GREATEST("usedCount" - 1, 0), "updatedAt" = now() WHERE "id" = ${redemption.couponId}`;
  return true;
}

/** Add an order's active quantities to Product.soldCount (call once, when the order is confirmed). */
export async function incrementSoldCount(tx: Tx, orderId: string): Promise<void> {
  await tx.$executeRaw`
    UPDATE "Product" p SET "soldCount" = p."soldCount" + s.qty
    FROM (
      SELECT "productId", SUM("quantity")::int AS qty FROM "OrderItem"
      WHERE "orderId" = ${orderId} AND "status" <> 'CANCELLED'
      GROUP BY "productId"
    ) s
    WHERE p."id" = s."productId"`;
}

/**
 * Reverses incrementSoldCount for units that stop being a sale (cancelled after confirmation, or returned).
 * Pass only units that were counted — items of a confirmed order; never below zero.
 */
export async function decrementSoldCount(tx: Tx, units: { variantId: string; quantity: number }[]): Promise<void> {
  const rows = units.filter((u) => u.quantity > 0);
  if (rows.length === 0) return;
  const variantIds = rows.map((u) => u.variantId);
  const quantities = rows.map((u) => u.quantity);
  await tx.$executeRaw`
    UPDATE "Product" p SET "soldCount" = GREATEST(p."soldCount" - s.qty, 0)
    FROM (
      SELECT v."productId", SUM(u.qty)::int AS qty
      FROM unnest(${variantIds}::text[], ${quantities}::int[]) AS u(variant_id, qty)
      JOIN "ProductVariant" v ON v."id" = u.variant_id
      GROUP BY v."productId"
    ) s
    WHERE p."id" = s."productId"`;
}

/** Items that were counted in Product.soldCount: everything except items of an order that was never confirmed. */
export function countedUnits<T extends { status: string; variantId: string; quantity: number }>(items: T[]): { variantId: string; quantity: number }[] {
  return items
    .filter((i) => !(UNPAID_STATUSES as readonly string[]).includes(i.status))
    .map((i) => ({ variantId: i.variantId, quantity: i.quantity }));
}

export function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

export const UNPAID_STATUSES = ['PENDING_PAYMENT', 'PAYMENT_FAILED'] as const;
export const PAID_PAYMENT_STATUSES = ['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED'] as const;

/** Interactive transaction options for the heavier order flows (stock, coupons, status changes). */
export const ORDER_TX = { maxWait: 10_000, timeout: 20_000 } as const;
