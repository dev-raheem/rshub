import { Injectable, Logger } from '@nestjs/common';
import {
  assertTransition,
  deriveOrderStatus,
  formatINR,
  STATUS_LABELS,
  type OrderStatus,
  type StatusActor,
} from '@rshub/shared';
import { renderEmail } from '../../common/messaging/email-template.js';
import { AppConfig } from '../../config/app-config.js';
import { AppException } from '../../common/errors/app-exception.js';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service.js';
import type { TrackingSource } from '../../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { CommissionSnapshotService } from './commission-snapshot.service.js';

export interface TransitionMeta {
  /** human readable note — stored as cancel reason / tracking description suffix */
  note?: string | null;
  location?: string | null;
  source?: TrackingSource;
  occurredAt?: Date;
}

/** Returned by every transition; pass to `publish()` AFTER the transaction commits. */
export interface StatusChange {
  orderId: string;
  orderNumber: string;
  userId: string;
  to: OrderStatus;
  itemIds: string[];
  shipmentIds: string[];
  sellerIds: string[];
  orderStatus: OrderStatus;
  note: string | null;
}

/** Statuses that produce a customer-visible tracking event on the shipment timeline. */
const TRACKED: OrderStatus[] = ['CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'];

/**
 * The single authority for order/shipment/item status changes. Validates every change against the
 * shared state machine (packages/shared/order-status.ts) for the acting party, keeps item, shipment
 * and order aggregates consistent, writes tracking events and applies commission side-effects.
 * Always call inside a transaction, then `publish()` the returned changes after commit.
 */
@Injectable()
export class OrderStateService {
  private readonly logger = new Logger(OrderStateService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly commissions: CommissionSnapshotService,
    private readonly notifications: NotificationsService,
    private readonly config: AppConfig,
  ) {}

  async transitionItems(
    tx: Tx,
    params: { itemIds: string[]; to: OrderStatus; actor: StatusActor } & TransitionMeta,
  ): Promise<StatusChange> {
    const { itemIds, to, actor } = params;
    if (itemIds.length === 0) throw AppException.badRequest('No items to update.');
    const items = await tx.orderItem.findMany({
      where: { id: { in: itemIds } },
      select: {
        id: true, orderId: true, shipmentId: true, sellerId: true, status: true,
        isReturnable: true, returnWindowDays: true, returnWindowEndsAt: true,
      },
    });
    if (items.length !== new Set(itemIds).size) throw AppException.notFound('Order item');
    const orderIds = [...new Set(items.map((i) => i.orderId))];
    if (orderIds.length !== 1) throw AppException.badRequest('Items must belong to the same order.');
    for (const item of items) assertTransition(item.status as OrderStatus, to, actor);

    const now = params.occurredAt ?? new Date();
    // A rejected return moves RETURN_REQUESTED → DELIVERED: keep the original delivery date and window.
    const isReturnRejection = to === 'DELIVERED' && items.every((i) => i.status === 'RETURN_REQUESTED');
    for (const item of items) {
      const data: Record<string, unknown> = { status: to };
      if (to === 'DELIVERED' && item.status !== 'RETURN_REQUESTED') {
        data.deliveredAt = now;
        data.returnWindowEndsAt = item.isReturnable && item.returnWindowDays > 0 ? new Date(now.getTime() + item.returnWindowDays * 86_400_000) : null;
      }
      if (to === 'CANCELLED') {
        data.cancelledAt = now;
        data.cancelReason = params.note ?? null;
      }
      await tx.orderItem.update({ where: { id: item.id }, data });

      // Commission side-effects (settlement only after the return window closes without a return)
      if (to === 'DELIVERED') {
        const eligibleAt =
          item.status === 'RETURN_REQUESTED'
            ? (item.returnWindowEndsAt ?? now)
            : ((data.returnWindowEndsAt as Date | null) ?? now);
        await tx.commission.updateMany({ where: { orderItemId: item.id, status: 'PENDING' }, data: { eligibleAt } });
      } else if (to === 'CANCELLED' || to === 'RETURNED') {
        await tx.commission.updateMany({ where: { orderItemId: item.id, status: { in: ['PENDING', 'ELIGIBLE'] } }, data: { status: 'REVERSED' } });
      } else if (to === 'RETURN_REQUESTED') {
        // hold settlement while a return is open
        await tx.commission.updateMany({ where: { orderItemId: item.id, status: 'ELIGIBLE' }, data: { status: 'PENDING' } });
      }
    }

    const shipmentIds = [...new Set(items.map((i) => i.shipmentId).filter((s): s is string => !!s))];
    for (const shipmentId of shipmentIds) {
      await this.recomputeShipment(tx, shipmentId, to, params, now, !isReturnRejection);
    }
    const orderId = orderIds[0]!;
    const orderStatus = await this.recomputeOrder(tx, orderId, now, to === 'CANCELLED' ? params.note : null);
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { orderNumber: true, userId: true } });
    return {
      orderId,
      orderNumber: order.orderNumber,
      userId: order.userId,
      to,
      itemIds: items.map((i) => i.id),
      shipmentIds,
      sellerIds: [...new Set(items.map((i) => i.sellerId))],
      orderStatus,
      note: params.note ?? null,
    };
  }

  /** Move every non-cancelled item of a shipment (a seller's package) to `to`. */
  async transitionShipment(
    tx: Tx,
    params: { shipmentId: string; to: OrderStatus; actor: StatusActor } & TransitionMeta,
  ): Promise<StatusChange> {
    const items = await tx.orderItem.findMany({
      where: { shipmentId: params.shipmentId, status: { not: 'CANCELLED' } },
      select: { id: true },
    });
    if (items.length === 0) throw AppException.conflict('This shipment has no active items.');
    return this.transitionItems(tx, { ...params, itemIds: items.map((i) => i.id) });
  }

  /**
   * Payment captured (online) or COD order placed: PENDING_PAYMENT/PAYMENT_FAILED → CONFIRMED,
   * clear the payment expiry and snapshot seller commissions. Idempotent.
   */
  async confirmOrder(tx: Tx, orderId: string, actor: StatusActor = 'SYSTEM'): Promise<StatusChange | null> {
    const items = await tx.orderItem.findMany({
      where: { orderId, status: { in: ['PENDING_PAYMENT', 'PAYMENT_FAILED'] } },
      select: { id: true },
    });
    if (items.length === 0) return null; // already confirmed (or cancelled)
    const change = await this.transitionItems(tx, { itemIds: items.map((i) => i.id), to: 'CONFIRMED', actor });
    await tx.order.update({ where: { id: orderId }, data: { confirmedAt: new Date(), expiresAt: null } });
    await this.commissions.createForOrder(tx, orderId);
    return change;
  }

  async recomputeOrder(tx: Tx, orderId: string, now = new Date(), cancelReason: string | null = null): Promise<OrderStatus> {
    const items = await tx.orderItem.findMany({ where: { orderId }, select: { status: true } });
    const status = deriveOrderStatus(items.map((i) => i.status as OrderStatus));
    const current = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true, deliveredAt: true, cancelledAt: true } });
    if (current.status !== status || (status === 'DELIVERED' && !current.deliveredAt) || (status === 'CANCELLED' && !current.cancelledAt)) {
      await tx.order.update({
        where: { id: orderId },
        data: {
          status,
          ...(status === 'DELIVERED' && !current.deliveredAt ? { deliveredAt: now } : {}),
          ...(status === 'CANCELLED' && !current.cancelledAt ? { cancelledAt: now, cancelReason: cancelReason ?? undefined } : {}),
        },
      });
    }
    return status;
  }

  private async recomputeShipment(tx: Tx, shipmentId: string, to: OrderStatus, meta: TransitionMeta, now: Date, track = true): Promise<void> {
    const items = await tx.orderItem.findMany({ where: { shipmentId }, select: { status: true } });
    const status = deriveOrderStatus(items.map((i) => i.status as OrderStatus));
    const shipment = await tx.shipment.findUniqueOrThrow({ where: { id: shipmentId }, select: { status: true } });
    if (shipment.status !== status) {
      await tx.shipment.update({
        where: { id: shipmentId },
        data: {
          status,
          ...(status === 'PACKED' ? { packedAt: now } : {}),
          ...(status === 'SHIPPED' ? { shippedAt: now } : {}),
          ...(status === 'DELIVERED' && track ? { deliveredAt: now } : {}),
          ...(status === 'CANCELLED' ? { cancelledAt: now } : {}),
        },
      });
    }
    if (track && TRACKED.includes(to)) {
      const label = STATUS_LABELS[to];
      await tx.trackingEvent.create({
        data: {
          shipmentId,
          status: to,
          description: meta.note && to !== 'CANCELLED' ? `${label} — ${meta.note}` : to === 'CANCELLED' && meta.note ? `${label}: ${meta.note}` : label,
          location: meta.location ?? null,
          source: meta.source ?? 'SYSTEM',
          occurredAt: now,
        },
      });
    }
  }

  /** Send customer/seller notifications for committed changes. Never throws. */
  async publish(changes: StatusChange | StatusChange[] | null | undefined): Promise<void> {
    const list = (Array.isArray(changes) ? changes : [changes]).filter((c): c is StatusChange => !!c);
    for (const c of list) {
      try {
        await this.publishOne(c);
      } catch (err) {
        this.logger.error(`publish(${c.orderNumber} → ${c.to}) failed: ${(err as Error).message}`);
      }
    }
  }

  private async publishOne(c: StatusChange): Promise<void> {
    const web = this.config.env.WEB_URL.replace(/\/$/, '');
    const orderUrl = `${web}/account/orders/${c.orderId}`;
    const data = { orderId: c.orderId, orderNumber: c.orderNumber, url: `/account/orders/${c.orderId}` };
    const label = STATUS_LABELS[c.to];
    const customer: Record<string, { title: string; body: string } | undefined> = {
      CONFIRMED: { title: 'Order confirmed 🎉', body: `Your order ${c.orderNumber} is confirmed. We'll notify you when it ships.` },
      PACKED: { title: 'Order packed', body: `Your order ${c.orderNumber} is packed and ready to ship.` },
      SHIPPED: { title: 'Order shipped 🚚', body: `Good news! Your order ${c.orderNumber} is on its way.` },
      OUT_FOR_DELIVERY: { title: 'Out for delivery', body: `Your order ${c.orderNumber} will be delivered today.` },
      DELIVERED: { title: 'Delivered ✅', body: `Your order ${c.orderNumber} has been delivered. Enjoy your purchase!` },
      CANCELLED: { title: 'Order cancelled', body: `Item(s) in order ${c.orderNumber} were cancelled${c.note ? `: ${c.note}` : '.'}` },
      RETURN_APPROVED: { title: 'Return approved', body: `Your return for order ${c.orderNumber} was approved. Our courier partner will pick it up.` },
      REFUND_INITIATED: { title: 'Refund initiated', body: `Your refund for order ${c.orderNumber} has been initiated.` },
      REFUNDED: { title: 'Refund completed', body: `Your refund for order ${c.orderNumber} has been processed.` },
    };
    const msg = customer[c.to];
    if (msg) {
      let email = null;
      if (c.to === 'CONFIRMED') {
        const order = await this.prisma.order.findUnique({ where: { id: c.orderId }, select: { totalPaise: true, paymentMethod: true } });
        email = renderEmail({
          subject: `Order confirmed — ${c.orderNumber}`,
          heading: 'Thank you for shopping with RSHUB!',
          paragraphs: [
            `Your order ${c.orderNumber} has been confirmed.`,
            order ? `Order total: ${formatINR(order.totalPaise)} (${order.paymentMethod === 'COD' ? 'Cash on Delivery' : 'Paid online'}).` : '',
            'You can track your order anytime from your account.',
          ].filter(Boolean),
          cta: { label: 'Track your order', url: orderUrl },
        });
      } else if (c.to === 'SHIPPED' || c.to === 'DELIVERED' || c.to === 'CANCELLED' || c.to === 'REFUNDED') {
        email = renderEmail({ subject: `${label} — ${c.orderNumber}`, heading: msg.title.replace(/[^\w\s—-]/g, '').trim(), paragraphs: [msg.body], cta: { label: 'View order', url: orderUrl } });
      }
      await this.notifications.notify(c.userId, { type: c.to.startsWith('REFUND') ? 'REFUND' : c.to.startsWith('RETURN') ? 'RETURN' : 'ORDER', title: msg.title, body: msg.body, data, email });
    }
    const sellerMsg: Record<string, { title: string; body: string } | undefined> = {
      CONFIRMED: { title: 'New order received', body: `Order ${c.orderNumber} is confirmed. Please process and pack it promptly.` },
      CANCELLED: { title: 'Order cancelled', body: `Item(s) in order ${c.orderNumber} were cancelled. Do not ship them.` },
      RETURN_REQUESTED: { title: 'Return requested', body: `A customer requested a return for order ${c.orderNumber}. Review it in your seller panel.` },
    };
    const sm = sellerMsg[c.to];
    if (sm) {
      for (const sellerId of c.sellerIds) {
        await this.notifications.notifySeller(sellerId, { type: 'SELLER', title: sm.title, body: sm.body, data: { orderId: c.orderId, url: `/seller/orders` } });
      }
    }
  }
}
