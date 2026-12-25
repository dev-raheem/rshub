import { Injectable } from '@nestjs/common';
import { canTransition, type OrderStatus, type Paginated } from '@rshub/shared';
import { AppException } from '../../common/errors/app-exception.js';
import { paginated, skipTake } from '../../common/http/pagination.js';
import { PrismaService, type Prisma } from '../../common/prisma/prisma.service.js';
import type { AdminOrderDetail, AdminOrderRow, AdminShipmentRow, AdminShipmentView } from './fulfilment.dto.js';
import { ACCEPT_SLA_MS, DISPATCH_SLA_MS, iso, isShipmentOverdue, parseShippingAddress } from './fulfilment.mappers.js';
import type { AdminOrdersQuery, AdminShipmentsQuery } from './fulfilment.schemas.js';

/** Order placed/confirmed before `cut` (confirmation time, falling back to placement). */
function confirmedBefore(cut: Date): Prisma.OrderWhereInput {
  return { OR: [{ confirmedAt: { lt: cut } }, { confirmedAt: null, placedAt: { lt: cut } }] };
}

/**
 * Packages that need ops attention: not accepted 24h after confirmation, not dispatched 48h after
 * confirmation, or in transit past the expected delivery date. Mirrors isShipmentOverdue().
 */
export function overdueWhere(now: Date): Prisma.ShipmentWhereInput {
  return {
    OR: [
      { status: 'CONFIRMED', order: confirmedBefore(new Date(now.getTime() - ACCEPT_SLA_MS)) },
      { status: { in: ['PROCESSING', 'PACKED'] }, order: confirmedBefore(new Date(now.getTime() - DISPATCH_SLA_MS)) },
      { status: { in: ['SHIPPED', 'OUT_FOR_DELIVERY'] }, expectedDeliveryAt: { lt: now } },
    ],
  };
}

const AUDIT_LIMIT = 300;

/** Read side of the admin Orders and Shipments screens (permission checks are on the controller). */
@Injectable()
export class AdminOrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(q: AdminOrdersQuery): Promise<Paginated<AdminOrderRow>> {
    const and: Prisma.OrderWhereInput[] = [];
    if (q.status) and.push({ status: q.status });
    if (q.paymentMethod) and.push({ paymentMethod: q.paymentMethod });
    if (q.paymentStatus) and.push({ paymentStatus: q.paymentStatus });
    if (q.from) and.push({ placedAt: { gte: q.from } });
    if (q.to) and.push({ placedAt: { lte: q.to } });
    if (q.sellerId) and.push({ items: { some: { sellerId: q.sellerId } } });
    if (q.q) {
      const phone = q.q.replace(/[\s()-]/g, '');
      and.push({
        OR: [
          { orderNumber: { contains: q.q, mode: 'insensitive' } },
          { user: { email: { contains: q.q, mode: 'insensitive' } } },
          ...(/^\+?\d{4,}$/.test(phone) ? [{ user: { phone: { contains: phone } } }] : []),
        ],
      });
    }
    const where: Prisma.OrderWhereInput = and.length ? { AND: and } : {};
    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        orderBy: [{ placedAt: 'desc' }, { id: 'desc' }],
        ...skipTake(q),
        select: {
          id: true,
          orderNumber: true,
          status: true,
          paymentMethod: true,
          paymentStatus: true,
          totalPaise: true,
          placedAt: true,
          deliveredAt: true,
          user: { select: { id: true, name: true, email: true, phone: true } },
          items: { select: { quantity: true, sellerId: true } },
          _count: { select: { shipments: true } },
        },
      }),
      this.prisma.order.count({ where }),
    ]);
    return paginated(
      rows.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status as OrderStatus,
        paymentMethod: o.paymentMethod,
        paymentStatus: o.paymentStatus,
        customer: { id: o.user.id, name: o.user.name, email: o.user.email, phone: o.user.phone },
        totalPaise: o.totalPaise,
        itemCount: o.items.reduce((s, i) => s + i.quantity, 0),
        shipmentCount: o._count.shipments,
        sellerCount: new Set(o.items.map((i) => i.sellerId)).size,
        placedAt: o.placedAt.toISOString(),
        deliveredAt: iso(o.deliveredAt),
      })),
      total,
      q,
    );
  }

  async detail(orderId: string): Promise<AdminOrderDetail> {
    const o = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        user: { select: { id: true, name: true, email: true, phone: true } },
        items: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: { seller: { select: { id: true, storeName: true } } } },
        shipments: {
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          include: {
            seller: { select: { id: true, storeName: true } },
            items: { select: { id: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
            events: { orderBy: [{ occurredAt: 'asc' }, { createdAt: 'asc' }] },
            invoice: { select: { id: true, invoiceNumber: true, issuedAt: true, totalPaise: true } },
          },
        },
        payments: { orderBy: { createdAt: 'asc' } },
        refunds: { orderBy: { createdAt: 'asc' } },
        invoices: { orderBy: { issuedAt: 'asc' } },
        returnRequests: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!o) throw AppException.notFound('Order');

    const refs: Prisma.AuditLogWhereInput[] = [
      { entityType: 'Order', entityId: o.id },
      { entityType: 'Shipment', entityId: { in: o.shipments.map((s) => s.id) } },
      { entityType: 'OrderItem', entityId: { in: o.items.map((i) => i.id) } },
      { entityType: 'Invoice', entityId: { in: o.invoices.map((i) => i.id) } },
      { entityType: 'Payment', entityId: { in: o.payments.map((p) => p.id) } },
      { entityType: 'Refund', entityId: { in: o.refunds.map((r) => r.id) } },
      { entityType: 'ReturnRequest', entityId: { in: o.returnRequests.map((r) => r.id) } },
    ];
    const audit = await this.prisma.auditLog.findMany({
      where: { OR: refs },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: AUDIT_LIMIT,
      include: { actor: { select: { id: true, name: true } } },
    });

    const shipments: AdminShipmentView[] = o.shipments.map((s) => ({
      id: s.id,
      seller: s.seller,
      status: s.status as OrderStatus,
      provider: s.provider,
      courierName: s.courierName,
      awbCode: s.awbCode,
      trackingUrl: s.trackingUrl,
      labelUrl: s.labelUrl,
      providerOrderId: s.providerOrderId,
      providerShipmentId: s.providerShipmentId,
      weightGrams: s.weightGrams,
      expectedDeliveryAt: iso(s.expectedDeliveryAt),
      packedAt: iso(s.packedAt),
      shippedAt: iso(s.shippedAt),
      deliveredAt: iso(s.deliveredAt),
      cancelledAt: iso(s.cancelledAt),
      createdAt: s.createdAt.toISOString(),
      itemIds: s.items.map((i) => i.id),
      events: s.events.map((e) => ({
        id: e.id,
        status: (e.status as OrderStatus | null) ?? null,
        description: e.description,
        location: e.location,
        occurredAt: e.occurredAt.toISOString(),
        source: e.source,
      })),
      invoice: s.invoice ? { id: s.invoice.id, invoiceNumber: s.invoice.invoiceNumber, issuedAt: s.invoice.issuedAt.toISOString(), totalPaise: s.invoice.totalPaise } : null,
    }));

    return {
      id: o.id,
      orderNumber: o.orderNumber,
      status: o.status as OrderStatus,
      paymentMethod: o.paymentMethod,
      paymentStatus: o.paymentStatus,
      placedAt: o.placedAt.toISOString(),
      confirmedAt: iso(o.confirmedAt),
      expiresAt: iso(o.expiresAt),
      cancelledAt: iso(o.cancelledAt),
      cancelReason: o.cancelReason,
      deliveredAt: iso(o.deliveredAt),
      notes: o.notes,
      customer: o.user,
      shippingAddress: parseShippingAddress(o.shippingAddress, o.deliveryState),
      summary: {
        itemsMrpPaise: o.itemsMrpPaise,
        itemsTotalPaise: o.itemsTotalPaise,
        productDiscountPaise: o.productDiscountPaise,
        couponDiscountPaise: o.couponDiscountPaise,
        couponCode: o.couponCode,
        shippingPaise: o.shippingPaise,
        codFeePaise: o.codFeePaise,
        taxIncludedPaise: o.taxIncludedPaise,
        totalPaise: o.totalPaise,
      },
      items: o.items.map((i) => ({
        id: i.id,
        shipmentId: i.shipmentId,
        productId: i.productId,
        variantId: i.variantId,
        seller: i.seller,
        title: i.title,
        variantTitle: i.variantTitle,
        imageUrl: i.imageUrl,
        sku: i.sku,
        hsnCode: i.hsnCode,
        quantity: i.quantity,
        unitPricePaise: i.unitPricePaise,
        unitMrpPaise: i.unitMrpPaise,
        lineTotalPaise: i.lineTotalPaise,
        couponDiscountPaise: i.couponDiscountPaise,
        netPaise: i.netPaise,
        taxablePaise: i.taxablePaise,
        gstRateBps: i.gstRateBps,
        cgstPaise: i.cgstPaise,
        sgstPaise: i.sgstPaise,
        igstPaise: i.igstPaise,
        status: i.status as OrderStatus,
        canCancel: canTransition(i.status as OrderStatus, 'CANCELLED', 'ADMIN'),
        cancelledAt: iso(i.cancelledAt),
        cancelReason: i.cancelReason,
        deliveredAt: iso(i.deliveredAt),
        returnWindowEndsAt: iso(i.returnWindowEndsAt),
      })),
      shipments,
      payments: o.payments.map((p) => ({
        id: p.id,
        provider: p.provider,
        status: p.status,
        amountPaise: p.amountPaise,
        currency: p.currency,
        providerOrderId: p.providerOrderId,
        providerPaymentId: p.providerPaymentId,
        method: p.method,
        failureReason: p.failureReason,
        capturedAt: iso(p.capturedAt),
        createdAt: p.createdAt.toISOString(),
      })),
      refunds: o.refunds.map((r) => ({
        id: r.id,
        orderItemId: r.orderItemId,
        returnRequestId: r.returnRequestId,
        amountPaise: r.amountPaise,
        status: r.status,
        method: r.method,
        reason: r.reason,
        providerRefundId: r.providerRefundId,
        reference: r.reference,
        processedAt: iso(r.processedAt),
        createdAt: r.createdAt.toISOString(),
      })),
      invoices: o.invoices.map((i) => ({
        id: i.id,
        invoiceNumber: i.invoiceNumber,
        shipmentId: i.shipmentId,
        sellerId: i.sellerId,
        financialYear: i.financialYear,
        issuedAt: i.issuedAt.toISOString(),
        totalPaise: i.totalPaise,
      })),
      returnRequests: o.returnRequests.map((r) => ({
        id: r.id,
        orderItemId: r.orderItemId,
        status: r.status,
        reason: r.reason,
        quantity: r.quantity,
        refundAmountPaise: r.refundAmountPaise,
        createdAt: r.createdAt.toISOString(),
      })),
      auditTrail: audit.map((a) => ({
        id: a.id,
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId,
        actor: a.actor,
        before: a.before,
        after: a.after,
        createdAt: a.createdAt.toISOString(),
      })),
    };
  }

  /** Order id for a shipment (admin screens return the refreshed order after a shipment action). */
  async orderIdOfShipment(shipmentId: string): Promise<string> {
    const s = await this.prisma.shipment.findUnique({ where: { id: shipmentId }, select: { orderId: true } });
    if (!s) throw AppException.notFound('Shipment');
    return s.orderId;
  }

  async shipments(q: AdminShipmentsQuery): Promise<Paginated<AdminShipmentRow>> {
    const now = new Date();
    const and: Prisma.ShipmentWhereInput[] = [];
    if (q.status) and.push({ status: q.status });
    if (q.provider) and.push({ provider: q.provider });
    if (q.sellerId) and.push({ sellerId: q.sellerId });
    if (q.overdue !== undefined) and.push(q.overdue ? overdueWhere(now) : { NOT: overdueWhere(now) });
    if (q.q) and.push({ OR: [{ order: { orderNumber: { contains: q.q, mode: 'insensitive' } } }, { awbCode: { contains: q.q, mode: 'insensitive' } }] });
    const where: Prisma.ShipmentWhereInput = and.length ? { AND: and } : {};
    const [rows, total] = await Promise.all([
      this.prisma.shipment.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...skipTake(q),
        include: {
          seller: { select: { id: true, storeName: true } },
          order: { select: { orderNumber: true, confirmedAt: true, placedAt: true } },
          items: { select: { quantity: true, status: true } },
          invoice: { select: { invoiceNumber: true } },
        },
      }),
      this.prisma.shipment.count({ where }),
    ]);
    return paginated(
      rows.map((s) => {
        const active = s.items.filter((i) => i.status !== 'CANCELLED');
        return {
          id: s.id,
          orderId: s.orderId,
          orderNumber: s.order.orderNumber,
          seller: s.seller,
          status: s.status as OrderStatus,
          provider: s.provider,
          courierName: s.courierName,
          awbCode: s.awbCode,
          trackingUrl: s.trackingUrl,
          itemCount: (active.length ? active : s.items).reduce((sum, i) => sum + i.quantity, 0),
          expectedDeliveryAt: iso(s.expectedDeliveryAt),
          shippedAt: iso(s.shippedAt),
          deliveredAt: iso(s.deliveredAt),
          createdAt: s.createdAt.toISOString(),
          overdue: isShipmentOverdue({ status: s.status as OrderStatus, expectedDeliveryAt: s.expectedDeliveryAt }, s.order.confirmedAt, s.order.placedAt, now),
          invoiceNumber: s.invoice?.invoiceNumber ?? null,
        };
      }),
      total,
      q,
    );
  }
}
