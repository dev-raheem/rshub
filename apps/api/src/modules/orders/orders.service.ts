import { Injectable } from '@nestjs/common';
import { isCustomerCancellable, type OrderDetail, type OrderStatus } from '@rshub/shared';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { AppException, ErrorCode } from '../../common/errors/app-exception.js';
import { DomainEvents } from '../../common/events/domain-events.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { OrderStateService } from '../order-state/order-state.service.js';
import { countedUnits, decrementSoldCount, lockOrder, ORDER_TX, undoCouponRedemption } from './order-tx.js';
import { OrderViewService } from './order-view.service.js';
import { isUnpaidOnline } from './order-view.js';

export interface CancelOrderInput {
  reason: string;
  itemIds?: string[];
}

/** Customer-side order mutations. Reads live in OrderViewService. */
@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orderState: OrderStateService,
    private readonly inventory: InventoryService,
    private readonly events: DomainEvents,
    private readonly views: OrderViewService,
  ) {}

  /**
   * Customer cancellation (before the package ships). Cancels the given items (or every cancellable
   * one), releases their stock and — when nothing is left and nothing was paid — gives the coupon
   * back. Refunds for prepaid orders follow through the `order.items_cancelled` event.
   */
  async cancel(user: AuthUser, orderId: string, input: CancelOrderInput): Promise<OrderDetail> {
    const owned = await this.prisma.order.findFirst({ where: { id: orderId, userId: user.id }, select: { id: true } });
    if (!owned) throw AppException.notFound('Order');

    const result = await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, orderId);
      const order = await tx.order.findUniqueOrThrow({
        where: { id: orderId },
        select: { paymentMethod: true, status: true, items: { select: { id: true, status: true, variantId: true, quantity: true } } },
      });
      const cancellable = order.items.filter((i) => isCustomerCancellable(i.status as OrderStatus));
      let targets: typeof order.items;
      if (input.itemIds && input.itemIds.length > 0) {
        const byId = new Map(order.items.map((i) => [i.id, i]));
        const ids = [...new Set(input.itemIds)];
        if (ids.some((id) => !byId.has(id))) throw AppException.notFound('Order item');
        targets = ids.map((id) => byId.get(id)!);
        const blocked = targets.filter((i) => !isCustomerCancellable(i.status as OrderStatus));
        if (blocked.length > 0) {
          throw AppException.conflict('Some of these items can no longer be cancelled.', ErrorCode.NOT_CANCELLABLE, { itemIds: blocked.map((i) => i.id) });
        }
      } else {
        targets = cancellable;
        if (targets.length === 0) throw AppException.conflict('This order can no longer be cancelled.', ErrorCode.NOT_CANCELLABLE);
      }
      if (isUnpaidOnline(order) && targets.length !== cancellable.length) {
        throw AppException.unprocessable('An order that is awaiting payment can only be cancelled in full.', ErrorCode.NOT_CANCELLABLE);
      }

      const itemIds = targets.map((i) => i.id);
      const change = await this.orderState.transitionItems(tx, { itemIds, to: 'CANCELLED', actor: 'CUSTOMER', note: input.reason });
      await this.inventory.release(tx, targets.map((i) => ({ variantId: i.variantId, quantity: i.quantity })), 'ORDER_CANCELLED', orderId, user.id);
      await decrementSoldCount(tx, countedUnits(targets));

      const remaining = await tx.orderItem.count({ where: { orderId, status: { not: 'CANCELLED' } } });
      const captured = await tx.payment.count({ where: { orderId, capturedAt: { not: null } } });
      if (remaining === 0 && captured === 0) {
        await undoCouponRedemption(tx, orderId);
        await tx.payment.updateMany({ where: { orderId, capturedAt: null }, data: { status: 'FAILED', failureReason: 'Order cancelled before payment' } });
        // Nothing was or will be collected (COD) or captured (online): keep the order in step with its payment rows.
        await tx.order.update({ where: { id: orderId }, data: { paymentStatus: 'FAILED' } });
      }
      return { change, itemIds };
    }, ORDER_TX);

    await this.events.emit('order.items_cancelled', { orderId, itemIds: result.itemIds, reason: input.reason, actor: 'CUSTOMER' });
    await this.orderState.publish(result.change);
    return this.views.detail(orderId, user.id);
  }
}
