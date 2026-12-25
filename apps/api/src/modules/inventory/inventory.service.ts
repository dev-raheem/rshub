import { Injectable } from '@nestjs/common';
import { AppException, ErrorCode } from '../../common/errors/app-exception.js';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service.js';

export type InventoryReason = 'INITIAL' | 'RESTOCK' | 'ADJUSTMENT' | 'ORDER' | 'ORDER_CANCELLED' | 'ORDER_EXPIRED' | 'RETURN';

export interface StockLine {
  variantId: string;
  quantity: number;
}

/**
 * The ONLY place stock changes. Every change is atomic at the row level and logged in InventoryLog.
 *  - reserve(): conditional decrement `UPDATE … SET stock = stock - q WHERE stock >= q` inside the
 *    caller's transaction. Concurrent orders for the last unit: exactly one succeeds.
 *  - release(): increment (cancellation, payment expiry, return received).
 *  - adjust(): seller/admin manual changes (never below zero; DB CHECK constraint is the backstop).
 * Product.totalStock is kept in sync for listing filters.
 */
@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  /** Decrement stock for all lines or throw OUT_OF_STOCK (caller's transaction rolls back). */
  async reserve(tx: Tx, lines: StockLine[], referenceId: string, actorId?: string | null): Promise<void> {
    // lock in a stable order to avoid deadlocks between concurrent multi-item orders
    const sorted = mergeLines(lines).sort((a, b) => a.variantId.localeCompare(b.variantId));
    for (const line of sorted) {
      const rows = await tx.$queryRaw<{ stock: number }[]>`
        UPDATE "Inventory" SET "stock" = "stock" - ${line.quantity}, "updatedAt" = now()
        WHERE "variantId" = ${line.variantId} AND "stock" >= ${line.quantity}
        RETURNING "stock"`;
      if (rows.length === 0) {
        const inv = await tx.inventory.findUnique({ where: { variantId: line.variantId }, select: { stock: true } });
        throw AppException.conflict(
          'Some items in your cart just went out of stock or have fewer units left.',
          ErrorCode.OUT_OF_STOCK,
          { variantId: line.variantId, requested: line.quantity, available: Math.max(0, inv?.stock ?? 0) },
        );
      }
      await tx.inventoryLog.create({
        data: { variantId: line.variantId, delta: -line.quantity, stockAfter: rows[0]!.stock, reason: 'ORDER', referenceId, actorId: actorId ?? null },
      });
    }
    await this.syncProductTotals(tx, sorted.map((l) => l.variantId));
  }

  /** Return stock (cancellation / payment expiry / return received). */
  async release(tx: Tx, lines: StockLine[], reason: InventoryReason, referenceId: string, actorId?: string | null): Promise<void> {
    const sorted = mergeLines(lines).sort((a, b) => a.variantId.localeCompare(b.variantId));
    for (const line of sorted) {
      const rows = await tx.$queryRaw<{ stock: number }[]>`
        UPDATE "Inventory" SET "stock" = "stock" + ${line.quantity}, "updatedAt" = now()
        WHERE "variantId" = ${line.variantId}
        RETURNING "stock"`;
      if (rows.length === 0) continue; // variant deleted — nothing to restock
      await tx.inventoryLog.create({
        data: { variantId: line.variantId, delta: line.quantity, stockAfter: rows[0]!.stock, reason, referenceId, actorId: actorId ?? null },
      });
    }
    await this.syncProductTotals(tx, sorted.map((l) => l.variantId));
  }

  /**
   * Manual stock change by seller/admin. `mode: 'set'` sets an absolute value; 'delta' adds/subtracts.
   * Returns the new stock.
   */
  async adjust(
    variantId: string,
    change: { mode: 'set' | 'delta'; value: number; note?: string },
    actorId: string,
    reason: InventoryReason = 'ADJUSTMENT',
  ): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      await tx.inventory.upsert({ where: { variantId }, create: { variantId, stock: 0 }, update: {} });
      // Lock the row so concurrent adjustments/reservations serialise (no lost updates).
      const locked = await tx.$queryRaw<{ stock: number }[]>`
        SELECT "stock" FROM "Inventory" WHERE "variantId" = ${variantId} FOR UPDATE`;
      const current = locked[0]?.stock ?? 0;
      const target = change.mode === 'set' ? change.value : current + change.value;
      if (!Number.isInteger(target) || target < 0) {
        throw AppException.badRequest('Stock cannot be negative.', ErrorCode.VALIDATION_FAILED);
      }
      const delta = target - current;
      const updated = await tx.inventory.update({ where: { variantId }, data: { stock: target } });
      if (delta !== 0) {
        await tx.inventoryLog.create({
          data: { variantId, delta, stockAfter: updated.stock, reason, actorId, note: change.note ?? null },
        });
      }
      await this.syncProductTotals(tx, [variantId]);
      return updated.stock;
    });
  }

  /** Recompute Product.totalStock for the products owning these variants. */
  async syncProductTotals(tx: Tx, variantIds: string[]): Promise<void> {
    if (variantIds.length === 0) return;
    await tx.$executeRaw`
      UPDATE "Product" p SET "totalStock" = COALESCE((
        SELECT SUM(i."stock") FROM "ProductVariant" v JOIN "Inventory" i ON i."variantId" = v."id"
        WHERE v."productId" = p."id" AND v."isActive"
      ), 0)
      WHERE p."id" IN (SELECT DISTINCT "productId" FROM "ProductVariant" WHERE "id" = ANY(${variantIds}::text[]))`;
  }
}

function mergeLines(lines: StockLine[]): StockLine[] {
  const map = new Map<string, number>();
  for (const l of lines) {
    if (!Number.isInteger(l.quantity) || l.quantity <= 0) throw AppException.badRequest('Invalid quantity');
    map.set(l.variantId, (map.get(l.variantId) ?? 0) + l.quantity);
  }
  return Array.from(map, ([variantId, quantity]) => ({ variantId, quantity }));
}
