import { Injectable, Logger } from '@nestjs/common';
import { RETURN_REASON_LABELS, type Paginated, type ReturnRequestInput, type ReturnRequestView } from '@rshub/shared';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { AuditService } from '../../common/audit/audit.service.js';
import { AppException, ErrorCode } from '../../common/errors/app-exception.js';
import { DomainEvents } from '../../common/events/domain-events.js';
import { paginated, skipTake } from '../../common/http/pagination.js';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service.js';
import type { Prisma, ReturnRequest } from '../../generated/prisma/client.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { OrderStateService, type StatusChange } from '../order-state/order-state.service.js';
import { decrementSoldCount, lockOrder, ORDER_TX } from '../orders/order-tx.js';
import { OrderErrorCode } from '../payments/payment-errors.js';
import { proratedRefundPaise } from '../payments/refund-math.js';
import { RefundsService } from '../payments/refunds.service.js';
import {
  OPEN_RETURN_STATUSES,
  returnViewInclude,
  toManagedReturnView,
  toReturnRequestView,
  type AdminReturnListQuery,
  type ManagedReturnView,
  type ReturnListQuery,
} from './return-view.js';

/** Who is acting on a return from the seller panel or the admin panel. */
export type ReturnActor = { kind: 'SELLER'; userId: string; sellerId: string } | { kind: 'ADMIN'; userId: string };

interface ActionResult {
  change: StatusChange | null;
  audit: { action: string; before: unknown; after: unknown };
}

/**
 * Return requests: customer request/withdraw, seller (own items) or admin (override) approve, reject,
 * pickup and receipt. Receipt restocks the units and starts the refund (Razorpay back to source for
 * prepaid orders, a MANUAL bank/UPI refund for COD that finance marks as processed).
 */
@Injectable()
export class ReturnsService {
  private readonly logger = new Logger(ReturnsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly orderState: OrderStateService,
    private readonly inventory: InventoryService,
    private readonly refunds: RefundsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly events: DomainEvents,
  ) {}

  // ── customer ───────────────────────────────────────────────────────────────

  async create(user: AuthUser, input: ReturnRequestInput): Promise<ReturnRequestView> {
    const head = await this.prisma.orderItem.findFirst({ where: { id: input.orderItemId, order: { userId: user.id } }, select: { orderId: true } });
    if (!head) throw AppException.notFound('Order item');

    const result = await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, head.orderId);
      const item = await tx.orderItem.findUniqueOrThrow({
        where: { id: input.orderItemId },
        select: { id: true, orderId: true, sellerId: true, status: true, quantity: true, netPaise: true, isReturnable: true, returnWindowEndsAt: true },
      });
      if (!item.isReturnable) throw AppException.unprocessable('This item is not eligible for return.', ErrorCode.NOT_RETURNABLE);
      const open = await tx.returnRequest.count({ where: { orderItemId: item.id, status: { in: OPEN_RETURN_STATUSES } } });
      if (open > 0) throw AppException.conflict('A return request is already open for this item.', OrderErrorCode.RETURN_EXISTS);
      if (item.status !== 'DELIVERED') throw AppException.unprocessable('Only delivered items can be returned.', ErrorCode.NOT_RETURNABLE);
      if (!item.returnWindowEndsAt || Date.now() > item.returnWindowEndsAt.getTime()) {
        throw AppException.unprocessable('The return window for this item has closed.', ErrorCode.NOT_RETURNABLE);
      }
      const quantity = input.quantity ?? item.quantity;
      if (quantity > item.quantity) {
        throw AppException.badRequest(`You can return at most ${item.quantity} unit(s) of this item.`, ErrorCode.VALIDATION_FAILED);
      }
      const rr = await tx.returnRequest.create({
        data: {
          orderId: item.orderId,
          orderItemId: item.id,
          userId: user.id,
          sellerId: item.sellerId,
          quantity,
          reason: input.reason,
          comment: input.comment || null,
          images: input.images ?? [],
          status: 'REQUESTED',
          refundAmountPaise: proratedRefundPaise(item.netPaise, item.quantity, quantity),
        },
      });
      const change = await this.orderState.transitionItems(tx, {
        itemIds: [item.id], to: 'RETURN_REQUESTED', actor: 'CUSTOMER', note: RETURN_REASON_LABELS[input.reason],
      });
      return { id: rr.id, change };
    }, ORDER_TX);

    await this.orderState.publish(result.change);
    return this.customerView(user.id, result.id);
  }

  async listMine(userId: string, q: ReturnListQuery): Promise<Paginated<ReturnRequestView>> {
    const where: Prisma.ReturnRequestWhereInput = { userId, ...(q.status ? { status: q.status } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.returnRequest.findMany({ where, include: returnViewInclude, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...skipTake(q) }),
      this.prisma.returnRequest.count({ where }),
    ]);
    return paginated(rows.map(toReturnRequestView), total, q);
  }

  async customerView(userId: string, id: string): Promise<ReturnRequestView> {
    const row = await this.prisma.returnRequest.findFirst({ where: { id, userId }, include: returnViewInclude });
    if (!row) throw AppException.notFound('Return request');
    return toReturnRequestView(row);
  }

  /** The customer withdraws their request while it is still awaiting a decision. */
  async cancelMine(user: AuthUser, id: string): Promise<ReturnRequestView> {
    const head = await this.prisma.returnRequest.findFirst({ where: { id, userId: user.id }, select: { orderId: true, sellerId: true } });
    if (!head) throw AppException.notFound('Return request');
    await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, head.orderId);
      const rr = await tx.returnRequest.findUniqueOrThrow({ where: { id } });
      if (rr.status !== 'REQUESTED') throw this.invalidState(rr, 'withdrawn');
      await tx.returnRequest.update({ where: { id }, data: { status: 'CANCELLED', resolutionNote: 'Withdrawn by the customer' } });
      // SYSTEM applies the customer's withdrawal (customers never move items back to DELIVERED themselves)
      await this.orderState.transitionItems(tx, { itemIds: [rr.orderItemId], to: 'DELIVERED', actor: 'SYSTEM', note: 'Return withdrawn' });
    }, ORDER_TX);
    await this.notifications.notifySeller(head.sellerId, {
      type: 'RETURN', title: 'Return withdrawn', body: 'A customer withdrew their return request. No action is needed.', data: { returnRequestId: id, url: '/seller/returns' },
    });
    return this.customerView(user.id, id);
  }

  // ── seller / admin ─────────────────────────────────────────────────────────

  async listManaged(q: AdminReturnListQuery, sellerId?: string): Promise<Paginated<ManagedReturnView>> {
    const where: Prisma.ReturnRequestWhereInput = {
      ...(sellerId ? { sellerId } : q.sellerId ? { sellerId: q.sellerId } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.orderId ? { orderId: q.orderId } : {}),
      ...(q.orderNumber ? { order: { orderNumber: q.orderNumber } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.returnRequest.findMany({ where, include: returnViewInclude, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...skipTake(q) }),
      this.prisma.returnRequest.count({ where }),
    ]);
    return paginated(rows.map(toManagedReturnView), total, q);
  }

  async managedView(id: string, sellerId?: string): Promise<ManagedReturnView> {
    const row = await this.prisma.returnRequest.findFirst({ where: { id, ...(sellerId ? { sellerId } : {}) }, include: returnViewInclude });
    if (!row) throw AppException.notFound('Return request');
    return toManagedReturnView(row);
  }

  async approve(id: string, actor: ReturnActor): Promise<ManagedReturnView> {
    return this.act(id, actor, async (tx, rr) => {
      if (rr.status !== 'REQUESTED') throw this.invalidState(rr, 'approved');
      await tx.returnRequest.update({ where: { id }, data: { status: 'APPROVED', approvedAt: new Date(), resolvedById: actor.userId } });
      const change = await this.orderState.transitionItems(tx, { itemIds: [rr.orderItemId], to: 'RETURN_APPROVED', actor: actor.kind, source: actor.kind });
      return { change, audit: { action: 'return.approve', before: { status: rr.status }, after: { status: 'APPROVED' } } };
    });
  }

  async reject(id: string, reason: string, actor: ReturnActor): Promise<ManagedReturnView> {
    const view = await this.act(id, actor, async (tx, rr) => {
      if (rr.status !== 'REQUESTED') throw this.invalidState(rr, 'rejected');
      await tx.returnRequest.update({ where: { id }, data: { status: 'REJECTED', resolutionNote: reason, resolvedById: actor.userId } });
      await this.orderState.transitionItems(tx, { itemIds: [rr.orderItemId], to: 'DELIVERED', actor: actor.kind, source: actor.kind, note: 'Return rejected' });
      // not published: the generic DELIVERED message would be wrong here — a dedicated notice is sent below
      return { change: null, audit: { action: 'return.reject', before: { status: rr.status }, after: { status: 'REJECTED', reason } } };
    });
    await this.notifications.notify(view.customer.id, {
      type: 'RETURN',
      title: 'Return request declined',
      body: `Your return request for "${view.productTitle}" (order ${view.orderNumber}) was declined: ${reason}`,
      data: { orderId: view.orderId, orderNumber: view.orderNumber, returnRequestId: id, url: `/account/orders/${view.orderId}` },
    });
    return view;
  }

  async pickedUp(id: string, awb: string | undefined, actor: ReturnActor): Promise<ManagedReturnView> {
    const view = await this.act(id, actor, async (tx, rr) => {
      if (rr.status !== 'APPROVED') throw this.invalidState(rr, 'marked as picked up');
      await tx.returnRequest.update({ where: { id }, data: { status: 'PICKED_UP', pickupAwb: awb ?? rr.pickupAwb } });
      return { change: null, audit: { action: 'return.picked_up', before: { status: rr.status }, after: { status: 'PICKED_UP', awb: awb ?? null } } };
    });
    await this.notifications.notify(view.customer.id, {
      type: 'RETURN',
      title: 'Return picked up',
      body: `Your return for "${view.productTitle}" (order ${view.orderNumber}) has been picked up. Your refund starts once it reaches the seller.`,
      data: { orderId: view.orderId, orderNumber: view.orderNumber, returnRequestId: id, url: `/account/orders/${view.orderId}` },
    });
    return view;
  }

  /**
   * The returned unit(s) reached the seller: item → RETURNED, stock released, refund started.
   * Calling it again on a RECEIVED return (e.g. the refund could not be started) only retries the refund.
   */
  async receive(id: string, actor: ReturnActor): Promise<ManagedReturnView> {
    const current = await this.managedView(id, actor.kind === 'SELLER' ? actor.sellerId : undefined);
    if (current.status !== 'RECEIVED') {
      await this.act(id, actor, async (tx, rr) => {
        if (rr.status !== 'APPROVED' && rr.status !== 'PICKED_UP') throw this.invalidState(rr, 'marked as received');
        await tx.returnRequest.update({ where: { id }, data: { status: 'RECEIVED', receivedAt: new Date() } });
        const item = await tx.orderItem.findUniqueOrThrow({ where: { id: rr.orderItemId }, select: { variantId: true } });
        const change = await this.orderState.transitionItems(tx, { itemIds: [rr.orderItemId], to: 'RETURNED', actor: actor.kind, source: actor.kind });
        await this.inventory.release(tx, [{ variantId: item.variantId, quantity: rr.quantity }], 'RETURN', rr.id, actor.userId);
        await decrementSoldCount(tx, [{ variantId: item.variantId, quantity: rr.quantity }]); // delivered units were counted
        return { change, audit: { action: 'return.receive', before: { status: rr.status }, after: { status: 'RECEIVED', restockedQty: rr.quantity } } };
      });
    }
    await this.startRefund(id);
    return this.managedView(id);
  }

  // ── internals ──────────────────────────────────────────────────────────────

  private async act(id: string, actor: ReturnActor, fn: (tx: Tx, rr: ReturnRequest) => Promise<ActionResult>): Promise<ManagedReturnView> {
    const head = await this.prisma.returnRequest.findFirst({
      where: { id, ...(actor.kind === 'SELLER' ? { sellerId: actor.sellerId } : {}) },
      select: { orderId: true },
    });
    if (!head) throw AppException.notFound('Return request');
    const change = await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, head.orderId);
      const rr = await tx.returnRequest.findUniqueOrThrow({ where: { id } });
      const res = await fn(tx, rr);
      await this.audit.record(
        { action: res.audit.action, entityType: 'ReturnRequest', entityId: id, before: res.audit.before, after: { ...(res.audit.after as object), by: actor.kind }, actorId: actor.userId },
        tx,
      );
      return res.change;
    }, ORDER_TX);
    await this.orderState.publish(change);
    return this.managedView(id);
  }

  /** Start the refund for a received return; failures are reported to finance instead of failing the receipt. */
  private async startRefund(id: string): Promise<void> {
    const rr = await this.prisma.returnRequest.findUniqueOrThrow({ where: { id }, select: { orderId: true, orderItemId: true, status: true } });
    if (rr.status !== 'RECEIVED') return;
    try {
      await this.refunds.refundReturn(id);
    } catch (err) {
      this.logger.error(`Refund for return ${id} could not be started: ${(err as Error).message}`);
      await this.notifications.notifyAdmins('refunds.manage', {
        type: 'REFUND',
        title: 'Return refund not started',
        body: `The refund for a received return could not be started (${(err as Error).message}). Retry with "Mark received" in Admin → Returns.`,
        data: { returnRequestId: id, orderId: rr.orderId, url: '/admin/returns' },
      });
    }
    // other workstreams (payouts, analytics) may react; the refunds listener is idempotent
    await this.events.emit('return.received', { returnRequestId: id, orderId: rr.orderId, orderItemId: rr.orderItemId });
  }

  private invalidState(rr: { status: string }, verb: string): AppException {
    return AppException.conflict(`This return is ${rr.status.toLowerCase().replace(/_/g, ' ')} and can't be ${verb}.`, OrderErrorCode.RETURN_INVALID_STATE, { status: rr.status });
  }
}
