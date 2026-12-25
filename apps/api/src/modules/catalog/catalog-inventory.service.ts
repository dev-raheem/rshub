import { Injectable } from '@nestjs/common';
import type { Paginated } from '@rshub/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { AppException } from '../../common/errors/app-exception.js';
import { DomainEvents } from '../../common/events/domain-events.js';
import { paginated, skipTake } from '../../common/http/pagination.js';
import { Prisma, PrismaService } from '../../common/prisma/prisma.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import type { InventoryItemView, InventoryLogView, ManagedVariantView, StockAdjustResult } from './catalog.dto.js';
import { CatalogErrorCode } from './catalog.errors.js';
import type { InventoryLogsQuery, StockAdjustInput, VariantPriceInput } from './catalog.schemas.js';
import { recomputeProductDenorm } from './product-card.js';
import { toManagedVariant } from './product-mappers.js';
import { escapeLike } from './search-text.js';

/** Default when a variant has no Inventory row yet (matches the Inventory.lowStockThreshold column default). */
const DEFAULT_LOW_STOCK = 5;

const inventoryItemSelect = {
  id: true,
  sku: true,
  title: true,
  color: true,
  size: true,
  isActive: true,
  pricePaise: true,
  mrpPaise: true,
  inventory: { select: { stock: true, lowStockThreshold: true } },
  product: {
    select: {
      id: true,
      title: true,
      slug: true,
      status: true,
      images: { orderBy: [{ position: 'asc' }, { createdAt: 'asc' }], take: 1, select: { url: true } },
      seller: { select: { id: true, storeName: true, slug: true } },
    },
  },
} satisfies Prisma.ProductVariantSelect;
type InventoryItemRow = Prisma.ProductVariantGetPayload<{ select: typeof inventoryItemSelect }>;

export interface InventoryListScope {
  sellerId?: string;
  q?: string;
  lowStockOnly?: boolean;
}

/**
 * Seller & admin stock / price management on top of the core InventoryService (the only writer of
 * Inventory.stock): ownership checks, audit trail, product denorm refresh and catalog events.
 */
@Injectable()
export class CatalogInventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
    private readonly events: DomainEvents,
  ) {}

  /** PATCH …/variants/:id/stock — never below zero (InventoryService rejects with 400). */
  async adjustStock(scope: { sellerId?: string }, variantId: string, input: StockAdjustInput, actorUserId: string): Promise<StockAdjustResult> {
    const v = await this.prisma.productVariant.findFirst({
      where: { id: variantId, product: { deletedAt: null, ...(scope.sellerId ? { sellerId: scope.sellerId } : {}) } },
      select: { id: true, sku: true, productId: true, product: { select: { sellerId: true } }, inventory: { select: { stock: true } } },
    });
    if (!v) throw AppException.notFound('Variant');
    const before = v.inventory?.stock ?? 0;
    const reason = input.mode === 'delta' && input.value > 0 ? 'RESTOCK' : 'ADJUSTMENT';
    const stock = await this.inventory.adjust(variantId, { mode: input.mode, value: input.value, note: input.note }, actorUserId, reason);
    await this.audit.record({
      action: 'catalog.variant.stock_adjust',
      entityType: 'ProductVariant',
      entityId: variantId,
      before: { stock: before },
      after: { stock, mode: input.mode, value: input.value, note: input.note ?? null, sku: v.sku },
    });
    const product = await this.prisma.product.findUniqueOrThrow({ where: { id: v.productId }, select: { totalStock: true } });
    await this.events.emit('product.changed', { productId: v.productId, sellerId: v.product.sellerId, change: 'stock' });
    return { variantId, stock, totalStock: product.totalStock };
  }

  /** PATCH …/variants/:id/price — price edits never send a live product back to review. */
  async updatePrice(scope: { sellerId?: string }, variantId: string, input: VariantPriceInput): Promise<ManagedVariantView> {
    const result = await this.prisma.$transaction(async (tx) => {
      const v = await tx.productVariant.findFirst({
        where: { id: variantId, product: { deletedAt: null, ...(scope.sellerId ? { sellerId: scope.sellerId } : {}) } },
        select: { id: true, sku: true, pricePaise: true, mrpPaise: true, productId: true, product: { select: { sellerId: true, status: true } } },
      });
      if (!v) throw AppException.notFound('Variant');
      if (v.product.status === 'ARCHIVED') {
        throw AppException.conflict('This product is archived and can no longer be edited.', CatalogErrorCode.PRODUCT_ARCHIVED);
      }
      const updated = await tx.productVariant.update({
        where: { id: variantId },
        data: { pricePaise: input.pricePaise, mrpPaise: input.mrpPaise },
        select: {
          id: true,
          sku: true,
          title: true,
          color: true,
          colorHex: true,
          size: true,
          attributes: true,
          pricePaise: true,
          mrpPaise: true,
          weightGrams: true,
          isDefault: true,
          isActive: true,
          position: true,
          inventory: { select: { stock: true, lowStockThreshold: true } },
        },
      });
      await recomputeProductDenorm(tx, v.productId);
      await this.audit.record(
        {
          action: 'catalog.variant.price_update',
          entityType: 'ProductVariant',
          entityId: variantId,
          before: { pricePaise: v.pricePaise, mrpPaise: v.mrpPaise },
          after: { pricePaise: input.pricePaise, mrpPaise: input.mrpPaise, sku: v.sku },
        },
        tx,
      );
      return { view: toManagedVariant(updated), productId: v.productId, sellerId: v.product.sellerId };
    });
    await this.events.emit('product.changed', { productId: result.productId, sellerId: result.sellerId, change: 'updated' });
    return result.view;
  }

  /**
   * Active variants of non-archived products; variants at/below their low-stock threshold first, then
   * lowest stock. `lowStockOnly` restricts to those at/below the threshold.
   */
  async list(scope: InventoryListScope, page: { page: number; pageSize: number }): Promise<Paginated<InventoryItemView>> {
    const conds: Prisma.Sql[] = [Prisma.sql`v."isActive"`, Prisma.sql`p."deletedAt" IS NULL`, Prisma.sql`p."status" <> 'ARCHIVED'::"ProductStatus"`];
    if (scope.sellerId) conds.push(Prisma.sql`p."sellerId" = ${scope.sellerId}`);
    const low = Prisma.sql`COALESCE(i."stock", 0) <= COALESCE(i."lowStockThreshold", ${DEFAULT_LOW_STOCK}::int)`;
    if (scope.lowStockOnly) conds.push(low);
    if (scope.q) {
      const like = `%${escapeLike(scope.q)}%`;
      conds.push(Prisma.sql`(p."title" ILIKE ${like} OR v."sku" ILIKE ${like} OR v."title" ILIKE ${like})`);
    }
    const from = Prisma.sql`"ProductVariant" v JOIN "Product" p ON p."id" = v."productId" LEFT JOIN "Inventory" i ON i."variantId" = v."id"`;
    const where = Prisma.join(conds, ' AND ');
    const { skip, take } = skipTake(page);
    const [ids, count] = await Promise.all([
      this.prisma.$queryRaw<{ id: string }[]>`
        SELECT v."id" FROM ${from} WHERE ${where}
        ORDER BY (${low}) DESC, COALESCE(i."stock", 0) ASC, p."title" ASC, v."position" ASC, v."id" ASC
        LIMIT ${take}::int OFFSET ${skip}::int`,
      this.prisma.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int AS n FROM ${from} WHERE ${where}`,
    ]);
    const rows = await this.prisma.productVariant.findMany({ where: { id: { in: ids.map((r) => r.id) } }, select: inventoryItemSelect });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const items = ids.map((r) => byId.get(r.id)).filter((r): r is InventoryItemRow => !!r).map(toInventoryItem);
    return paginated(items, count[0]?.n ?? 0, page);
  }

  /** Stock movement history (newest first). Sellers only see their own variants (404 otherwise). */
  async logs(scope: { sellerId?: string }, q: InventoryLogsQuery): Promise<Paginated<InventoryLogView>> {
    const ownership: Prisma.InventoryLogWhereInput = scope.sellerId ? { variant: { product: { sellerId: scope.sellerId } } } : {};
    if (q.variantId) {
      const owned = await this.prisma.productVariant.count({
        where: { id: q.variantId, ...(scope.sellerId ? { product: { sellerId: scope.sellerId } } : {}) },
      });
      if (!owned) throw AppException.notFound('Variant');
    }
    const where: Prisma.InventoryLogWhereInput = { ...ownership, ...(q.variantId ? { variantId: q.variantId } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.inventoryLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: { variant: { select: { sku: true } } },
        ...skipTake(q),
      }),
      this.prisma.inventoryLog.count({ where }),
    ]);
    return paginated(
      rows.map((l) => ({
        id: l.id,
        variantId: l.variantId,
        sku: l.variant.sku,
        delta: l.delta,
        stockAfter: l.stockAfter,
        reason: l.reason,
        referenceId: l.referenceId,
        note: l.note,
        createdAt: l.createdAt.toISOString(),
      })),
      total,
      q,
    );
  }
}

function toInventoryItem(v: InventoryItemRow): InventoryItemView {
  const stock = v.inventory?.stock ?? 0;
  const lowStockThreshold = v.inventory?.lowStockThreshold ?? DEFAULT_LOW_STOCK;
  return {
    variantId: v.id,
    sku: v.sku,
    variantTitle: v.title,
    color: v.color,
    size: v.size,
    isActive: v.isActive,
    pricePaise: v.pricePaise,
    mrpPaise: v.mrpPaise,
    stock,
    lowStockThreshold,
    isLowStock: stock <= lowStockThreshold,
    product: {
      id: v.product.id,
      title: v.product.title,
      slug: v.product.slug,
      status: v.product.status,
      imageUrl: v.product.images[0]?.url ?? null,
    },
    seller: v.product.seller,
  };
}
