import { Injectable, Logger } from '@nestjs/common';
import { assertTransition, canTransition, type OrderStatus } from '@rshub/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { AppException, ErrorCode } from '../../common/errors/app-exception.js';
import { DomainEvents } from '../../common/events/domain-events.js';
import { Prisma, PrismaService, type Tx } from '../../common/prisma/prisma.service.js';
import { RedisService } from '../../common/redis/redis.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { InvoicesService } from '../invoices/invoices.service.js';
import { OrderStateService, type StatusChange } from '../order-state/order-state.service.js';
import { countedUnits, decrementSoldCount } from '../orders/order-tx.js';
import { FulfilmentError } from './fulfilment.dto.js';
import { SELLER_CANCELLABLE, SELLER_HIDDEN_STATUSES } from './fulfilment.mappers.js';
import type { AdminCancelInput, AdminStatusInput, PackInput, SellerStatusInput, ShipInput } from './fulfilment.schemas.js';
import { buildShipmentContext, loadShipmentForContext } from './shipment-context.js';
import { ShippingService } from './shipping/shipping.service.js';

export type FulfilmentActor = { kind: 'SELLER'; userId: string; sellerId: string } | { kind: 'ADMIN'; userId: string };

const TX = { timeout: 20_000, maxWait: 10_000 } as const;

interface RunOptions {
  note?: string | null;
  location?: string | null;
  audit: { action: string; after?: Record<string, unknown> };
  /** runs after the row lock, before the transition (e.g. extra preconditions) */
  before?: (tx: Tx, current: { status: OrderStatus; provider: string }) => Promise<void>;
  /** runs after the transition inside the same transaction; may return extra audit fields */
  after?: (tx: Tx) => Promise<Record<string, unknown> | void>;
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

/**
 * Seller and admin fulfilment mutations. Every status change goes through OrderStateService inside a
 * transaction that also writes the audit record; notifications and domain events are published only
 * after commit. Shipment rows are locked (SELECT … FOR UPDATE) so concurrent clicks can't double-apply.
 */
@Injectable()
export class ShipmentActionsService {
  private readonly logger = new Logger(ShipmentActionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly orderState: OrderStateService,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
    private readonly events: DomainEvents,
    private readonly invoices: InvoicesService,
    private readonly shipping: ShippingService,
    private readonly redis: RedisService,
  ) {}

  // ── shared plumbing ─────────────────────────────────────────────────────
  /** Lock the shipment row; sellers only ever see their own confirmed packages (404 otherwise). */
  private async lock(tx: Tx, shipmentId: string, actor: FulfilmentActor): Promise<{ status: OrderStatus; provider: string; orderId: string }> {
    const rows =
      actor.kind === 'SELLER'
        ? await tx.$queryRaw<{ status: OrderStatus; provider: string; orderId: string }[]>`
            SELECT "status"::text AS "status", "provider"::text AS "provider", "orderId" FROM "Shipment"
            WHERE "id" = ${shipmentId} AND "sellerId" = ${actor.sellerId} FOR UPDATE`
        : await tx.$queryRaw<{ status: OrderStatus; provider: string; orderId: string }[]>`
            SELECT "status"::text AS "status", "provider"::text AS "provider", "orderId" FROM "Shipment"
            WHERE "id" = ${shipmentId} FOR UPDATE`;
    const row = rows[0];
    if (!row || (actor.kind === 'SELLER' && SELLER_HIDDEN_STATUSES.includes(row.status))) throw AppException.notFound('Order');
    return row;
  }

  private async run(shipmentId: string, actor: FulfilmentActor, to: OrderStatus, opts: RunOptions): Promise<void> {
    const change = await this.prisma.$transaction(async (tx) => {
      const current = await this.lock(tx, shipmentId, actor);
      await opts.before?.(tx, current);
      const change = await this.orderState.transitionShipment(tx, {
        shipmentId,
        to,
        actor: actor.kind,
        note: opts.note ?? null,
        location: opts.location ?? null,
        source: actor.kind,
      });
      const extra = (await opts.after?.(tx)) ?? {};
      await this.audit.record(
        {
          action: opts.audit.action,
          entityType: 'Shipment',
          entityId: shipmentId,
          before: { status: current.status },
          after: { status: to, ...(opts.audit.after ?? {}), ...extra },
          actorId: actor.userId,
        },
        tx,
      );
      return change;
    }, TX);
    await this.afterCommit([change]);
  }

  /** Publish notifications and emit `shipment.delivered` for packages that reached DELIVERED. */
  async afterCommit(changes: StatusChange[]): Promise<void> {
    await this.orderState.publish(changes);
    const delivered = changes.filter((c) => c.to === 'DELIVERED');
    for (const c of delivered) {
      const shipments = await this.prisma.shipment.findMany({
        where: { id: { in: c.shipmentIds }, status: 'DELIVERED' },
        select: { id: true, sellerId: true },
      });
      for (const s of shipments) await this.events.emit('shipment.delivered', { orderId: c.orderId, shipmentId: s.id, sellerId: s.sellerId });
    }
  }

  // ── seller + admin transitions ───────────────────────────────────────────
  accept(shipmentId: string, actor: FulfilmentActor): Promise<void> {
    return this.run(shipmentId, actor, 'PROCESSING', { audit: { action: actor.kind === 'SELLER' ? 'shipment.accept' : 'shipment.admin_status' } });
  }

  /** → PACKED and issue the GST invoice in the same transaction. */
  async pack(shipmentId: string, input: PackInput, actor: FulfilmentActor): Promise<void> {
    await this.withInvoiceRetry(() =>
      this.run(shipmentId, actor, 'PACKED', {
        audit: { action: 'shipment.pack', after: { weightGrams: input.weightGrams, lengthCm: input.lengthCm ?? null, breadthCm: input.breadthCm ?? null, heightCm: input.heightCm ?? null } },
        after: async (tx) => {
          await tx.shipment.update({ where: { id: shipmentId }, data: { weightGrams: input.weightGrams } });
          const invoice = await this.invoices.createForShipment(tx, shipmentId);
          return { invoiceNumber: invoice.invoiceNumber };
        },
      }),
    );
  }

  /**
   * Two brand-new sellers can pick the same invoice code at the same instant; the unique invoice
   * number then rejects one transaction (rolled back, nothing burnt) and a retry picks the next code.
   */
  private async withInvoiceRetry<T>(fn: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await fn();
      } catch (err) {
        if (attempt >= 3 || !isUniqueViolation(err)) throw err;
        this.logger.warn(`Invoice number collision, retrying pack (attempt ${attempt + 1})`);
      }
    }
  }

  /** → SHIPPED. MANUAL: the seller supplies courier + AWB. SHIPROCKET: book the courier automatically. */
  async ship(shipmentId: string, input: ShipInput, actor: FulfilmentActor): Promise<void> {
    const pre = await loadShipmentForContext(this.prisma, { id: shipmentId, sellerId: actor.kind === 'SELLER' ? actor.sellerId : undefined });
    if (!pre) throw AppException.notFound('Order');
    assertTransition(pre.status as OrderStatus, 'SHIPPED', actor.kind);
    const kind = await this.shipping.activeKind();
    if (kind === 'MANUAL' && (!input.courierName || !input.awbCode)) {
      throw AppException.badRequest('Enter the courier name and AWB (tracking) number to ship this order.', ErrorCode.VALIDATION_FAILED);
    }
    const lockKey = `fulfilment:ship-lock:${shipmentId}`;
    const locked = await this.redis.client.set(lockKey, '1', 'EX', 120, 'NX');
    if (locked !== 'OK') throw AppException.conflict('This package is already being shipped. Please wait a moment.', FulfilmentError.SHIPMENT_BUSY);
    try {
      const dims = { ...(await this.packedDimensions(shipmentId)), ...stripUndefined({ weightGrams: input.weightGrams, lengthCm: input.lengthCm, breadthCm: input.breadthCm, heightCm: input.heightCm }) };
      const ctx = buildShipmentContext(
        pre,
        dims,
        kind === 'MANUAL' ? { courierName: input.courierName!, awbCode: input.awbCode!, trackingUrl: input.trackingUrl ?? null } : undefined,
      );
      const provider = this.shipping.provider(kind);
      const created = await provider.createShipment(ctx);
      try {
        await this.run(shipmentId, actor, 'SHIPPED', {
          note: `${created.courierName} · AWB ${created.awbCode}`,
          audit: { action: actor.kind === 'SELLER' ? 'shipment.ship' : 'shipment.admin_status', after: { provider: kind, courierName: created.courierName, awbCode: created.awbCode } },
          after: async (tx) => {
            await this.assertAwbFree(tx, created.awbCode, shipmentId);
            await tx.shipment.update({
              where: { id: shipmentId },
              data: {
                provider: kind,
                courierName: created.courierName,
                awbCode: created.awbCode,
                trackingUrl: created.trackingUrl,
                providerOrderId: created.providerOrderId ?? null,
                providerShipmentId: created.providerShipmentId ?? null,
                labelUrl: created.labelUrl ?? null,
                expectedDeliveryAt: created.expectedDeliveryAt ?? null,
                ...(dims.weightGrams ? { weightGrams: dims.weightGrams } : {}),
              },
            });
          },
        });
      } catch (err) {
        if (kind === 'SHIPROCKET') {
          await provider
            .cancel({ id: shipmentId, awbCode: created.awbCode, providerOrderId: created.providerOrderId ?? null, providerShipmentId: created.providerShipmentId ?? null })
            .catch((e: Error) => this.logger.error(`Could not roll back Shiprocket booking for ${shipmentId}: ${e.message}`));
        }
        throw err;
      }
    } finally {
      await this.redis.del(lockKey);
    }
  }

  private async assertAwbFree(tx: Tx, awbCode: string, shipmentId: string): Promise<void> {
    const clash = await tx.shipment.findFirst({ where: { awbCode, id: { not: shipmentId } }, select: { id: true } });
    if (clash) throw AppException.conflict('This AWB number is already used by another shipment.', FulfilmentError.AWB_IN_USE);
  }

  /** Package dimensions recorded when it was packed (stored with the pack audit record). */
  private async packedDimensions(shipmentId: string): Promise<{ weightGrams?: number; lengthCm?: number; breadthCm?: number; heightCm?: number }> {
    const log = await this.prisma.auditLog.findFirst({
      where: { entityType: 'Shipment', entityId: shipmentId, action: 'shipment.pack' },
      orderBy: { createdAt: 'desc' },
      select: { after: true },
    });
    const a = (log?.after ?? {}) as Record<string, unknown>;
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);
    return stripUndefined({ weightGrams: num(a.weightGrams), lengthCm: num(a.lengthCm), breadthCm: num(a.breadthCm), heightCm: num(a.heightCm) });
  }

  /** Seller delivery updates — MANUAL shipments only (courier-integrated ones update via webhook). */
  sellerStatus(shipmentId: string, input: SellerStatusInput, actor: FulfilmentActor): Promise<void> {
    return this.run(shipmentId, actor, input.to, {
      note: input.note,
      location: input.location,
      audit: { action: 'shipment.status', after: { note: input.note ?? null, location: input.location ?? null } },
      before: async (_tx, current) => {
        if (current.provider !== 'MANUAL') {
          throw AppException.conflict('Delivery updates for this package come from the courier automatically.', FulfilmentError.PROVIDER_MANAGED);
        }
      },
    });
  }

  /** Admin override: any legal transition (PACKED issues the invoice; SHIPPED may record courier details). */
  async adminStatus(shipmentId: string, input: AdminStatusInput, actor: FulfilmentActor): Promise<void> {
    const work = () =>
      this.run(shipmentId, actor, input.to, {
        note: input.note,
        location: input.location,
        audit: { action: 'shipment.admin_status', after: { note: input.note ?? null, location: input.location ?? null } },
        after: async (tx) => {
          const extra: Record<string, unknown> = {};
          if (input.to === 'PACKED') {
            if (input.weightGrams) await tx.shipment.update({ where: { id: shipmentId }, data: { weightGrams: input.weightGrams } });
            extra.invoiceNumber = (await this.invoices.createForShipment(tx, shipmentId)).invoiceNumber;
          }
          if (input.to === 'SHIPPED' && (input.courierName || input.awbCode || input.trackingUrl)) {
            if (input.awbCode) await this.assertAwbFree(tx, input.awbCode, shipmentId);
            await tx.shipment.update({
              where: { id: shipmentId },
              data: {
                ...(input.courierName ? { courierName: input.courierName } : {}),
                ...(input.awbCode ? { awbCode: input.awbCode } : {}),
                ...(input.trackingUrl ? { trackingUrl: input.trackingUrl } : {}),
              },
            });
            Object.assign(extra, stripUndefined({ courierName: input.courierName, awbCode: input.awbCode }));
          }
          return extra;
        },
      });
    await (input.to === 'PACKED' ? this.withInvoiceRetry(work) : work());
  }

  // ── cancellations ────────────────────────────────────────────────────────
  /** Seller cancels their whole package before it ships; stock is released and refunds follow via events. */
  async sellerCancel(shipmentId: string, reason: string, actor: FulfilmentActor & { kind: 'SELLER' }): Promise<void> {
    const result = await this.prisma.$transaction(async (tx) => {
      const current = await this.lock(tx, shipmentId, actor);
      if (!SELLER_CANCELLABLE.includes(current.status)) {
        throw AppException.conflict('This package can no longer be cancelled.', ErrorCode.NOT_CANCELLABLE, { status: current.status });
      }
      const items = await tx.orderItem.findMany({ where: { shipmentId, status: { not: 'CANCELLED' } }, select: { id: true, status: true, variantId: true, quantity: true } });
      const itemIds = items.map((i) => i.id);
      const change = await this.orderState.transitionItems(tx, { itemIds, to: 'CANCELLED', actor: 'SELLER', note: reason, source: 'SELLER' });
      await this.inventory.release(tx, items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })), 'ORDER_CANCELLED', current.orderId, actor.userId);
      await decrementSoldCount(tx, countedUnits(items));
      await this.audit.record(
        { action: 'shipment.cancel', entityType: 'Shipment', entityId: shipmentId, before: { status: current.status }, after: { status: 'CANCELLED', reason, itemIds }, actorId: actor.userId },
        tx,
      );
      return { change, orderId: current.orderId, itemIds };
    }, TX);
    await this.afterCommit([result.change]);
    await this.events.emit('order.items_cancelled', { orderId: result.orderId, itemIds: result.itemIds, reason, actor: 'SELLER' });
  }

  /** Admin cancels specific items (or every cancellable item) of an order. */
  async adminCancel(orderId: string, input: AdminCancelInput, actor: FulfilmentActor): Promise<{ itemIds: string[] }> {
    const result = await this.prisma.$transaction(async (tx) => {
      // lock order shipments first (same order as seller/courier paths: shipment → order) to avoid deadlocks
      await tx.$queryRaw`SELECT "id" FROM "Shipment" WHERE "orderId" = ${orderId} ORDER BY "id" FOR UPDATE`;
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
      if (locked.length === 0) throw AppException.notFound('Order');
      const items = await tx.orderItem.findMany({ where: { orderId }, select: { id: true, status: true, variantId: true, quantity: true } });
      let targets: typeof items;
      if (input.itemIds) {
        const byId = new Map(items.map((i) => [i.id, i]));
        if (input.itemIds.some((id) => !byId.has(id))) throw AppException.notFound('Order item');
        targets = [...new Set(input.itemIds)].map((id) => byId.get(id)!);
        const blocked = targets.filter((i) => !canTransition(i.status as OrderStatus, 'CANCELLED', 'ADMIN'));
        if (blocked.length) {
          throw AppException.conflict('Some of these items can no longer be cancelled.', ErrorCode.NOT_CANCELLABLE, { itemIds: blocked.map((i) => i.id) });
        }
      } else {
        targets = items.filter((i) => canTransition(i.status as OrderStatus, 'CANCELLED', 'ADMIN'));
        if (targets.length === 0) throw AppException.conflict('Nothing in this order can be cancelled any more.', ErrorCode.NOT_CANCELLABLE);
      }
      const itemIds = targets.map((i) => i.id);
      const change = await this.orderState.transitionItems(tx, { itemIds, to: 'CANCELLED', actor: 'ADMIN', note: input.reason, source: 'ADMIN' });
      await this.inventory.release(tx, targets.map((i) => ({ variantId: i.variantId, quantity: i.quantity })), 'ORDER_CANCELLED', orderId, actor.userId);
      await decrementSoldCount(tx, countedUnits(targets));
      await this.audit.record(
        {
          action: 'order.cancel',
          entityType: 'Order',
          entityId: orderId,
          before: { items: targets.map((i) => ({ id: i.id, status: i.status })) },
          after: { status: 'CANCELLED', reason: input.reason, itemIds },
          actorId: actor.userId,
        },
        tx,
      );
      return { change, itemIds };
    }, TX);
    await this.afterCommit([result.change]);
    await this.events.emit('order.items_cancelled', { orderId, itemIds: result.itemIds, reason: input.reason, actor: 'ADMIN' });
    return { itemIds: result.itemIds };
  }
}

function stripUndefined<T extends Record<string, unknown>>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}
