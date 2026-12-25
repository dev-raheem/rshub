import { Injectable, Logger } from '@nestjs/common';
import { maskPhone, ORDER_STATUSES, stateName, type OrderStatus, type Paginated } from '@rshub/shared';
import { AppException } from '../../common/errors/app-exception.js';
import { paginated, skipTake } from '../../common/http/pagination.js';
import { PrismaService, type Prisma } from '../../common/prisma/prisma.service.js';
import { FulfilmentError, type SellerOrderCounts, type SellerOrderDetail, type SellerOrderItemView, type SellerOrderSummary } from './fulfilment.dto.js';
import {
  ACCEPT_SLA_MS,
  acceptDeadline,
  allocateCharges,
  iso,
  isSlaBreached,
  parseShippingAddress,
  SELLER_HIDDEN_STATUSES,
  sellerAllowedActions,
  sellerTotals,
  toTrackingEventView,
} from './fulfilment.mappers.js';
import type { SellerOrdersQuery } from './fulfilment.schemas.js';
import { renderPackingSlip } from './packing-slip.js';
import { loadShipmentForContext, packageMoney } from './shipment-context.js';
import { ShiprocketClient } from './shipping/shiprocket.client.js';

export const sellerItemSelect = {
  id: true,
  productId: true,
  title: true,
  variantTitle: true,
  imageUrl: true,
  sku: true,
  hsnCode: true,
  quantity: true,
  unitPricePaise: true,
  lineTotalPaise: true,
  couponDiscountPaise: true,
  netPaise: true,
  cgstPaise: true,
  sgstPaise: true,
  igstPaise: true,
  gstRateBps: true,
  status: true,
} satisfies Prisma.OrderItemSelect;

const summarySelect = {
  id: true,
  orderId: true,
  status: true,
  provider: true,
  courierName: true,
  awbCode: true,
  trackingUrl: true,
  createdAt: true,
  order: {
    select: { orderNumber: true, paymentMethod: true, paymentStatus: true, placedAt: true, confirmedAt: true, shippingAddress: true, deliveryState: true },
  },
  items: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: sellerItemSelect },
} satisfies Prisma.ShipmentSelect;

type SummaryRow = Prisma.ShipmentGetPayload<{ select: typeof summarySelect }>;
type ItemRow = Prisma.OrderItemGetPayload<{ select: typeof sellerItemSelect }>;

/** Buyer phone is shown while the package is being fulfilled, masked afterwards (privacy). */
const PHONE_VISIBLE: OrderStatus[] = ['CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY'];
/** Packing slip / courier label is available from acceptance until delivery. */
const LABEL_STATUSES: OrderStatus[] = ['PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY'];

function toItemView(i: ItemRow): SellerOrderItemView {
  return {
    id: i.id,
    productId: i.productId,
    title: i.title,
    variantTitle: i.variantTitle,
    imageUrl: i.imageUrl,
    sku: i.sku,
    hsnCode: i.hsnCode,
    quantity: i.quantity,
    unitPricePaise: i.unitPricePaise,
    lineTotalPaise: i.lineTotalPaise,
    couponDiscountPaise: i.couponDiscountPaise,
    netPaise: i.netPaise,
    taxPaise: i.cgstPaise + i.sgstPaise + i.igstPaise,
    gstRateBps: i.gstRateBps,
    status: i.status as OrderStatus,
  };
}

function toSummary(s: SummaryRow, now: Date): SellerOrderSummary {
  const status = s.status as OrderStatus;
  const addr = parseShippingAddress(s.order.shippingAddress, s.order.deliveryState);
  return {
    shipmentId: s.id,
    orderId: s.orderId,
    orderNumber: s.order.orderNumber,
    status,
    provider: s.provider,
    paymentMethod: s.order.paymentMethod,
    paymentStatus: s.order.paymentStatus,
    buyer: { name: addr.name, city: addr.city, state: addr.state, pincode: addr.pincode },
    items: s.items.map(toItemView),
    totals: sellerTotals(s.items),
    courierName: s.courierName,
    awbCode: s.awbCode,
    trackingUrl: s.trackingUrl,
    slaBreached: isSlaBreached(status, s.order.confirmedAt, s.order.placedAt, now),
    acceptBy: iso(acceptDeadline(status, s.order.confirmedAt, s.order.placedAt)),
    placedAt: s.order.placedAt.toISOString(),
    createdAt: s.createdAt.toISOString(),
  };
}

/** CONFIRMED packages whose 24h accept deadline has passed. */
export function slaBreachedWhere(now: Date): Prisma.ShipmentWhereInput {
  const cutoff = new Date(now.getTime() - ACCEPT_SLA_MS);
  return { status: 'CONFIRMED', order: { OR: [{ confirmedAt: { lt: cutoff } }, { confirmedAt: null, placedAt: { lt: cutoff } }] } };
}

/** Read side of the seller panel's Orders area. Every query is scoped to the caller's sellerId. */
@Injectable()
export class SellerOrdersService {
  private readonly logger = new Logger(SellerOrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly shiprocket: ShiprocketClient,
  ) {}

  private visible(sellerId: string): Prisma.ShipmentWhereInput {
    return { sellerId, status: { notIn: SELLER_HIDDEN_STATUSES } };
  }

  async list(sellerId: string, q: SellerOrdersQuery): Promise<Paginated<SellerOrderSummary>> {
    const now = new Date();
    const and: Prisma.ShipmentWhereInput[] = [this.visible(sellerId)];
    if (q.status) and.push({ status: q.status });
    if (q.q) and.push({ order: { orderNumber: { contains: q.q, mode: 'insensitive' } } });
    if (q.slaBreached !== undefined) and.push(q.slaBreached ? slaBreachedWhere(now) : { NOT: slaBreachedWhere(now) });
    const where: Prisma.ShipmentWhereInput = { AND: and };
    const [rows, total] = await Promise.all([
      this.prisma.shipment.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...skipTake(q), select: summarySelect }),
      this.prisma.shipment.count({ where }),
    ]);
    return paginated(rows.map((r) => toSummary(r, now)), total, q);
  }

  async counts(sellerId: string): Promise<SellerOrderCounts> {
    const now = new Date();
    const [groups, breached] = await Promise.all([
      this.prisma.shipment.groupBy({ by: ['status'], where: this.visible(sellerId), _count: { _all: true } }),
      this.prisma.shipment.count({ where: { AND: [this.visible(sellerId), slaBreachedWhere(now)] } }),
    ]);
    const counts = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0])) as Record<OrderStatus, number>;
    let total = 0;
    for (const g of groups) {
      counts[g.status as OrderStatus] = g._count._all;
      total += g._count._all;
    }
    return { counts, total, slaBreached: breached };
  }

  async detail(sellerId: string, shipmentId: string): Promise<SellerOrderDetail> {
    const s = await this.prisma.shipment.findFirst({
      where: { id: shipmentId, ...this.visible(sellerId) },
      select: {
        ...summarySelect,
        weightGrams: true,
        labelUrl: true,
        expectedDeliveryAt: true,
        packedAt: true,
        shippedAt: true,
        deliveredAt: true,
        cancelledAt: true,
        events: { orderBy: [{ occurredAt: 'asc' }, { createdAt: 'asc' }], select: { status: true, description: true, location: true, occurredAt: true } },
        invoice: { select: { id: true, invoiceNumber: true, issuedAt: true } },
        order: {
          select: {
            ...summarySelect.order.select,
            shippingPaise: true,
            codFeePaise: true,
            shipments: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true, items: { select: { netPaise: true } } } },
          },
        },
      },
    });
    if (!s) throw AppException.notFound('Order');
    const status = s.status as OrderStatus;
    const summary = toSummary(s, new Date());
    const address = parseShippingAddress(s.order.shippingAddress, s.order.deliveryState);
    const charges = allocateCharges(
      s.order.shippingPaise + s.order.codFeePaise,
      s.order.shipments.map((x) => ({ id: x.id, netPaise: x.items.reduce((sum, i) => sum + i.netPaise, 0) })),
    );
    const activeNet = s.items.filter((i) => i.status !== 'CANCELLED').reduce((sum, i) => sum + i.netPaise, 0);
    const codAmountPaise = s.order.paymentMethod === 'COD' && status !== 'CANCELLED' ? activeNet + (charges.get(s.id) ?? 0) : 0;
    return {
      ...summary,
      shippingAddress: { ...address, phone: PHONE_VISIBLE.includes(status) ? address.phone : maskPhone(address.phone) },
      weightGrams: s.weightGrams,
      labelUrl: s.labelUrl,
      expectedDeliveryAt: iso(s.expectedDeliveryAt),
      packedAt: iso(s.packedAt),
      shippedAt: iso(s.shippedAt),
      deliveredAt: iso(s.deliveredAt),
      cancelledAt: iso(s.cancelledAt),
      codAmountPaise,
      events: s.events.map(toTrackingEventView),
      invoice: s.invoice ? { id: s.invoice.id, invoiceNumber: s.invoice.invoiceNumber, issuedAt: s.invoice.issuedAt.toISOString() } : null,
      allowedActions: sellerAllowedActions(status, s.provider, !!s.invoice),
    };
  }

  /**
   * Shipping label for the package: Shiprocket packages redirect to the courier label (generated on
   * demand if it was not ready at booking); manual packages get a packing slip PDF.
   */
  async label(sellerId: string, shipmentId: string): Promise<{ kind: 'redirect'; url: string } | { kind: 'pdf'; buffer: Buffer; fileName: string }> {
    const s = await loadShipmentForContext(this.prisma, { id: shipmentId, sellerId });
    if (!s) throw AppException.notFound('Order');
    const status = s.status as OrderStatus;
    if (!LABEL_STATUSES.includes(status)) {
      throw AppException.conflict('A shipping label is available once the order is accepted and until it is delivered.', FulfilmentError.LABEL_UNAVAILABLE, { status });
    }
    if (s.provider === 'SHIPROCKET') {
      if (s.labelUrl) return { kind: 'redirect', url: s.labelUrl };
      if (s.providerShipmentId) {
        const res = await this.shiprocket.generateLabel(s.providerShipmentId);
        if (res.label_url) {
          await this.prisma.shipment.update({ where: { id: s.id }, data: { labelUrl: res.label_url } });
          return { kind: 'redirect', url: res.label_url };
        }
        this.logger.warn(`Shiprocket returned no label for shipment ${s.id}; falling back to a packing slip`);
      }
    }
    const addr = parseShippingAddress(s.order.shippingAddress, s.order.deliveryState);
    const money = packageMoney(s);
    const buffer = await renderPackingSlip({
      orderNumber: s.order.orderNumber,
      shipmentId: s.id,
      orderDate: s.order.placedAt,
      paymentMethod: s.order.paymentMethod,
      collectablePaise: money.collectablePaise,
      courierName: s.courierName,
      awbCode: s.awbCode,
      weightGrams: s.weightGrams,
      from: {
        name: s.seller.legalName,
        phone: s.seller.phone,
        lines: [s.seller.pickupLine1, s.seller.pickupLine2, `${s.seller.pickupCity}, ${stateName(s.seller.pickupState)} - ${s.seller.pickupPincode}`].filter((x): x is string => !!x),
      },
      to: { name: addr.name, phone: addr.phone, line1: addr.line1, line2: addr.line2, landmark: addr.landmark, city: addr.city, state: addr.state, pincode: addr.pincode },
      items: s.items.map((i) => ({ sku: i.sku, title: i.variantTitle ? `${i.title} (${i.variantTitle})` : i.title, quantity: i.quantity })),
    });
    return { kind: 'pdf', buffer, fileName: `PackingSlip-${s.order.orderNumber}.pdf` };
  }
}
