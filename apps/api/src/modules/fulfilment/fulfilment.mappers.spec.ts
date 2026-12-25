import {
  allocateCharges,
  isShipmentOverdue,
  isSlaBreached,
  parseShippingAddress,
  sellerAllowedActions,
  sellerTotals,
  tenDigitPhone,
} from './fulfilment.mappers.js';

const H = 3_600_000;

describe('fulfilment mappers', () => {
  it('parses the address snapshot defensively', () => {
    const a = parseShippingAddress({ name: 'Asha', phone: '+919876543210', line1: '12 MG Road', line2: '', city: 'Pune', state: 'MH', pincode: '411001' });
    expect(a).toMatchObject({ name: 'Asha', line2: null, landmark: null, state: 'MH', stateName: 'Maharashtra', pincode: '411001' });
    expect(parseShippingAddress(null, 'KA')).toMatchObject({ name: '', state: 'KA', stateName: 'Karnataka' });
  });

  it('totals active items, or all items when everything is cancelled', () => {
    const base = { quantity: 1, lineTotalPaise: 1000, couponDiscountPaise: 100, netPaise: 900, cgstPaise: 50, sgstPaise: 50, igstPaise: 0 };
    expect(sellerTotals([{ ...base, status: 'CONFIRMED' }, { ...base, quantity: 2, status: 'CANCELLED' }])).toEqual({
      itemCount: 1, itemsTotalPaise: 1000, couponDiscountPaise: 100, netPaise: 900, taxPaise: 100,
    });
    expect(sellerTotals([{ ...base, status: 'CANCELLED' }, { ...base, status: 'CANCELLED' }]).netPaise).toBe(1800);
  });

  it('flags the 24h accept SLA only for CONFIRMED packages', () => {
    const now = new Date('2026-12-24T12:00:00Z');
    const placed = new Date(now.getTime() - 30 * H);
    expect(isSlaBreached('CONFIRMED', new Date(now.getTime() - 25 * H), placed, now)).toBe(true);
    expect(isSlaBreached('CONFIRMED', new Date(now.getTime() - 23 * H), placed, now)).toBe(false);
    expect(isSlaBreached('PROCESSING', new Date(now.getTime() - 25 * H), placed, now)).toBe(false);
    expect(isSlaBreached('CONFIRMED', null, placed, now)).toBe(true);
  });

  it('computes ops overdue state', () => {
    const now = new Date('2026-12-24T12:00:00Z');
    const confirmed = new Date(now.getTime() - 50 * H);
    expect(isShipmentOverdue({ status: 'PACKED', expectedDeliveryAt: null }, confirmed, confirmed, now)).toBe(true);
    expect(isShipmentOverdue({ status: 'PACKED', expectedDeliveryAt: null }, new Date(now.getTime() - 30 * H), confirmed, now)).toBe(false);
    expect(isShipmentOverdue({ status: 'SHIPPED', expectedDeliveryAt: new Date(now.getTime() - H) }, confirmed, confirmed, now)).toBe(true);
    expect(isShipmentOverdue({ status: 'SHIPPED', expectedDeliveryAt: new Date(now.getTime() + H) }, confirmed, confirmed, now)).toBe(false);
    expect(isShipmentOverdue({ status: 'DELIVERED', expectedDeliveryAt: null }, confirmed, confirmed, now)).toBe(false);
  });

  it('allocates order charges proportionally with the remainder on the first shipment', () => {
    const m = allocateCharges(4000, [{ id: 'a', netPaise: 1000 }, { id: 'b', netPaise: 2000 }]);
    expect(m.get('b')).toBe(2666);
    expect(m.get('a')).toBe(1334);
    expect([...m.values()].reduce((s, v) => s + v, 0)).toBe(4000);
    expect(allocateCharges(0, [{ id: 'a', netPaise: 10 }]).get('a')).toBe(0);
    expect(allocateCharges(100, [{ id: 'a', netPaise: 0 }, { id: 'b', netPaise: 0 }]).get('a')).toBe(100);
    expect(allocateCharges(100, []).size).toBe(0);
  });

  it('derives seller actions from status and provider', () => {
    expect(sellerAllowedActions('CONFIRMED', 'MANUAL', false)).toEqual(['accept', 'cancel']);
    expect(sellerAllowedActions('PACKED', 'MANUAL', true)).toEqual(['ship', 'cancel', 'label', 'invoice']);
    expect(sellerAllowedActions('SHIPPED', 'MANUAL', true)).toEqual(['mark_out_for_delivery', 'mark_delivered', 'label', 'invoice']);
    expect(sellerAllowedActions('SHIPPED', 'SHIPROCKET', true)).toEqual(['label', 'invoice']);
    expect(sellerAllowedActions('CANCELLED', 'MANUAL', false)).toEqual([]);
  });

  it('normalises phones to 10 digits', () => {
    expect(tenDigitPhone('+91 98765-43210')).toBe('9876543210');
    expect(tenDigitPhone('9876543210')).toBe('9876543210');
  });
});
