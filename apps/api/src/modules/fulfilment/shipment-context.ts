import type { Prisma, PrismaService, Tx } from '../../common/prisma/prisma.service.js';
import { allocateCharges, parseShippingAddress } from './fulfilment.mappers.js';
import type { ShipmentContext } from './shipping/shipping-provider.js';

export const DEFAULT_DIMENSIONS_CM = { lengthCm: 10, breadthCm: 10, heightCm: 10 };
export const DEFAULT_WEIGHT_GRAMS = 500;

export const shipmentContextSelect = {
  id: true,
  status: true,
  orderId: true,
  sellerId: true,
  provider: true,
  weightGrams: true,
  awbCode: true,
  courierName: true,
  trackingUrl: true,
  labelUrl: true,
  providerOrderId: true,
  providerShipmentId: true,
  createdAt: true,
  seller: {
    select: {
      legalName: true, storeName: true, phone: true, email: true,
      pickupLine1: true, pickupLine2: true, pickupCity: true, pickupState: true, pickupPincode: true,
    },
  },
  order: {
    select: {
      orderNumber: true, placedAt: true, paymentMethod: true, shippingAddress: true, deliveryState: true,
      shippingPaise: true, codFeePaise: true,
      user: { select: { email: true } },
      shipments: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true, items: { select: { netPaise: true } } } },
    },
  },
  items: {
    where: { status: { not: 'CANCELLED' } },
    orderBy: { createdAt: 'asc' },
    select: { title: true, variantTitle: true, sku: true, quantity: true, unitPricePaise: true, netPaise: true, hsnCode: true, gstRateBps: true },
  },
} satisfies Prisma.ShipmentSelect;

type Db = Tx | PrismaService;
export type ShipmentForContext = NonNullable<Awaited<ReturnType<typeof loadShipmentForContext>>>;

export function loadShipmentForContext(db: Db, where: { id: string; sellerId?: string }) {
  return db.shipment.findFirst({
    where: { id: where.id, ...(where.sellerId ? { sellerId: where.sellerId, status: { notIn: ['PENDING_PAYMENT', 'PAYMENT_FAILED'] } } : {}) },
    select: shipmentContextSelect,
  });
}

/** This package's share of order shipping + COD fee, and the amount the courier collects (COD only). */
export function packageMoney(s: ShipmentForContext): { itemsNetPaise: number; chargesPaise: number; collectablePaise: number } {
  const itemsNetPaise = s.items.reduce((sum, i) => sum + i.netPaise, 0);
  const charges = allocateCharges(
    s.order.shippingPaise + s.order.codFeePaise,
    s.order.shipments.map((x) => ({ id: x.id, netPaise: x.items.reduce((sum, i) => sum + i.netPaise, 0) })),
  );
  const chargesPaise = charges.get(s.id) ?? 0;
  return { itemsNetPaise, chargesPaise, collectablePaise: s.order.paymentMethod === 'COD' ? itemsNetPaise + chargesPaise : 0 };
}

export function buildShipmentContext(
  s: ShipmentForContext,
  dims: { weightGrams?: number | null; lengthCm?: number; breadthCm?: number; heightCm?: number },
  manual?: ShipmentContext['manual'],
): ShipmentContext {
  const addr = parseShippingAddress(s.order.shippingAddress, s.order.deliveryState);
  const money = packageMoney(s);
  return {
    shipmentId: s.id,
    orderId: s.orderId,
    orderNumber: s.order.orderNumber,
    orderDate: s.order.placedAt,
    paymentMethod: s.order.paymentMethod,
    ...money,
    pickup: {
      name: s.seller.legalName,
      phone: s.seller.phone,
      email: s.seller.email,
      line1: s.seller.pickupLine1,
      line2: s.seller.pickupLine2,
      city: s.seller.pickupCity,
      state: s.seller.pickupState,
      pincode: s.seller.pickupPincode,
    },
    delivery: {
      name: addr.name,
      phone: addr.phone,
      email: s.order.user.email,
      line1: addr.line1,
      line2: addr.line2,
      landmark: addr.landmark,
      city: addr.city,
      state: addr.state,
      pincode: addr.pincode,
    },
    items: s.items.map((i) => ({
      name: i.variantTitle ? `${i.title} (${i.variantTitle})` : i.title,
      sku: i.sku,
      units: i.quantity,
      unitPricePaise: i.unitPricePaise,
      netPaise: i.netPaise,
      hsnCode: i.hsnCode,
      gstRateBps: i.gstRateBps,
    })),
    weightGrams: dims.weightGrams ?? s.weightGrams ?? DEFAULT_WEIGHT_GRAMS,
    lengthCm: dims.lengthCm ?? DEFAULT_DIMENSIONS_CM.lengthCm,
    breadthCm: dims.breadthCm ?? DEFAULT_DIMENSIONS_CM.breadthCm,
    heightCm: dims.heightCm ?? DEFAULT_DIMENSIONS_CM.heightCm,
    manual,
  };
}
