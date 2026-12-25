import type { OrderStatus } from '@rshub/shared';
import type { ShippingProviderKind } from '../fulfilment.dto.js';

export interface ShipmentParty {
  name: string;
  phone: string;
  email: string | null;
  line1: string;
  line2: string | null;
  landmark?: string | null;
  city: string;
  /** two-letter state code */
  state: string;
  pincode: string;
}

export interface ShipmentLine {
  name: string;
  sku: string;
  units: number;
  /** tax-inclusive unit selling price */
  unitPricePaise: number;
  /** what the buyer pays for the line after coupon (tax inclusive) */
  netPaise: number;
  hsnCode: string;
  gstRateBps: number;
}

/** Everything a provider needs to book a package with a courier. */
export interface ShipmentContext {
  shipmentId: string;
  orderId: string;
  orderNumber: string;
  orderDate: Date;
  paymentMethod: 'COD' | 'RAZORPAY';
  itemsNetPaise: number;
  /** this package's share of order shipping + COD fee */
  chargesPaise: number;
  /** amount to collect on delivery (COD) — itemsNet + charges; 0 for prepaid */
  collectablePaise: number;
  pickup: ShipmentParty;
  delivery: ShipmentParty;
  items: ShipmentLine[];
  weightGrams: number;
  lengthCm: number;
  breadthCm: number;
  heightCm: number;
  /** MANUAL only: courier booked by the seller */
  manual?: { courierName: string; awbCode: string; trackingUrl?: string | null };
}

export interface CreatedShipment {
  awbCode: string;
  courierName: string;
  trackingUrl: string | null;
  providerOrderId?: string | null;
  providerShipmentId?: string | null;
  labelUrl?: string | null;
  expectedDeliveryAt?: Date | null;
}

export interface CourierEvent {
  /** provider status label, e.g. "IN TRANSIT" */
  rawStatus: string;
  /** mapped lifecycle status, null for informational/RTO events */
  status: OrderStatus | null;
  description: string;
  /** raw courier scan text, e.g. "Shipment picked up" (when the provider gives one) */
  activity?: string | null;
  location: string | null;
  occurredAt: Date;
}

export interface ServiceabilityResult {
  serviceable: boolean;
  etaDays: number | null;
  codAvailable: boolean;
}

export interface ProviderShipmentRef {
  id: string;
  awbCode: string | null;
  providerOrderId: string | null;
  providerShipmentId: string | null;
}

/** A shipping integration. Implementations: ManualShippingProvider, ShiprocketProvider. */
export interface ShippingProvider {
  readonly kind: ShippingProviderKind;
  createShipment(ctx: ShipmentContext): Promise<CreatedShipment>;
  track(awbCode: string): Promise<CourierEvent[]>;
  cancel(shipment: ProviderShipmentRef): Promise<void>;
  serviceability(pickupPincode: string | null, deliveryPincode: string, weightGrams: number, cod: boolean): Promise<ServiceabilityResult>;
}
