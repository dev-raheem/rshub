import { stateName } from '@rshub/shared';
import { tenDigitPhone } from '../fulfilment.mappers.js';
import type { ShipmentContext } from './shipping-provider.js';

const rupees = (paise: number): number => Math.round(paise) / 100;

/** "2026-12-24 15:30" in IST, as Shiprocket expects for order_date. */
export function shiprocketDate(d: Date): string {
  const ist = new Date(d.getTime() + 330 * 60_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${ist.getUTCFullYear()}-${p(ist.getUTCMonth() + 1)}-${p(ist.getUTCDate())} ${p(ist.getUTCHours())}:${p(ist.getUTCMinutes())}`;
}

/** Shiprocket order reference: unique per package (an order can have one package per seller). */
export function shiprocketOrderRef(ctx: Pick<ShipmentContext, 'orderNumber' | 'shipmentId'>): string {
  return `${ctx.orderNumber}-${ctx.shipmentId.slice(-6).toUpperCase()}`;
}

/** Body for POST /orders/create/adhoc. Prices are tax-inclusive rupees; weight in kg; dimensions in cm. */
export function buildAdhocOrderPayload(ctx: ShipmentContext, pickupLocation: string): Record<string, unknown> {
  const [first, ...rest] = ctx.delivery.name.trim().split(/\s+/);
  const isCod = ctx.paymentMethod === 'COD';
  return {
    order_id: shiprocketOrderRef(ctx),
    order_date: shiprocketDate(ctx.orderDate),
    pickup_location: pickupLocation,
    billing_customer_name: first || ctx.delivery.name,
    billing_last_name: rest.join(' '),
    billing_address: ctx.delivery.line1,
    billing_address_2: [ctx.delivery.line2, ctx.delivery.landmark].filter(Boolean).join(', '),
    billing_city: ctx.delivery.city,
    billing_pincode: ctx.delivery.pincode,
    billing_state: stateName(ctx.delivery.state),
    billing_country: 'India',
    billing_email: ctx.delivery.email ?? '',
    billing_phone: tenDigitPhone(ctx.delivery.phone),
    shipping_is_billing: true,
    order_items: ctx.items.map((i) => ({
      name: i.name.slice(0, 200),
      sku: i.sku,
      units: i.units,
      selling_price: rupees(Math.round(i.netPaise / i.units)),
      discount: 0,
      tax: i.gstRateBps / 100,
      hsn: i.hsnCode,
    })),
    payment_method: isCod ? 'COD' : 'Prepaid',
    shipping_charges: rupees(ctx.chargesPaise),
    giftwrap_charges: 0,
    transaction_charges: 0,
    total_discount: 0,
    sub_total: rupees(ctx.itemsNetPaise),
    length: ctx.lengthCm,
    breadth: ctx.breadthCm,
    height: ctx.heightCm,
    weight: Math.max(0.1, Math.round(ctx.weightGrams / 10) / 100),
  };
}
