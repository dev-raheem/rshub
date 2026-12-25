import { buildAdhocOrderPayload, shiprocketDate, shiprocketOrderRef } from './shiprocket-payload.js';
import type { ShipmentContext } from './shipping-provider.js';

const ctx: ShipmentContext = {
  shipmentId: 'cmshipment000000000abc123',
  orderId: 'o1',
  orderNumber: 'RS2612240001',
  orderDate: new Date('2026-12-24T10:00:00Z'),
  paymentMethod: 'COD',
  itemsNetPaise: 2_999_800,
  chargesPaise: 4_000,
  collectablePaise: 3_003_800,
  pickup: { name: 'Acme', phone: '+919800000000', email: 'a@x.in', line1: '1 Industrial Area', line2: null, city: 'Mumbai', state: 'MH', pincode: '400001' },
  delivery: { name: 'Asha Kumari Verma', phone: '+919876543210', email: 'asha@x.in', line1: '12 MG Road', line2: 'Flat 4', landmark: 'Near Park', city: 'Pune', state: 'MH', pincode: '411001' },
  items: [{ name: 'Phone', sku: 'SKU-1', units: 2, unitPricePaise: 1_499_900, netPaise: 2_999_800, hsnCode: '8517', gstRateBps: 1800 }],
  weightGrams: 1250,
  lengthCm: 20,
  breadthCm: 15,
  heightCm: 8,
};

describe('Shiprocket payload', () => {
  it('formats IST order dates and unique references', () => {
    expect(shiprocketDate(new Date('2026-12-24T10:00:00Z'))).toBe('2026-12-24 15:30');
    expect(shiprocketOrderRef(ctx)).toBe('RS2612240001-ABC123');
  });

  it('builds an adhoc order body', () => {
    const p = buildAdhocOrderPayload(ctx, 'Primary');
    expect(p).toMatchObject({
      order_id: 'RS2612240001-ABC123',
      pickup_location: 'Primary',
      billing_customer_name: 'Asha',
      billing_last_name: 'Kumari Verma',
      billing_address_2: 'Flat 4, Near Park',
      billing_state: 'Maharashtra',
      billing_country: 'India',
      billing_phone: '9876543210',
      payment_method: 'COD',
      sub_total: 29998,
      shipping_charges: 40,
      weight: 1.25,
      length: 20,
    });
    expect(p.order_items).toEqual([{ name: 'Phone', sku: 'SKU-1', units: 2, selling_price: 14999, discount: 0, tax: 18, hsn: '8517' }]);
    expect(buildAdhocOrderPayload({ ...ctx, paymentMethod: 'RAZORPAY', weightGrams: 20 }, 'Primary')).toMatchObject({ payment_method: 'Prepaid', weight: 0.1 });
  });
});
