import type { ShipmentView } from '@rshub/shared';
import { describe, expect, it } from 'vitest';
import { cancellableItems, invoiceHref, itemsForShipment, returnWindowOpen, sortEvents, timelineSteps, unassignedItems } from './order-logic';

const ship = (over: Partial<ShipmentView>): Pick<ShipmentView, 'status' | 'events' | 'shippedAt' | 'deliveredAt'> => ({
  status: 'CONFIRMED',
  events: [],
  shippedAt: null,
  deliveredAt: null,
  ...over,
});

describe('timelineSteps', () => {
  it('marks steps before the current status done', () => {
    const steps = timelineSteps(ship({ status: 'SHIPPED', events: [{ status: 'SHIPPED', description: 'x', location: 'Delhi', occurredAt: '2026-01-02T10:00:00Z' }] }));
    expect(steps.map((s) => s.state)).toEqual(['done', 'done', 'done', 'current', 'upcoming', 'upcoming']);
    expect(steps[3]?.at).toBe('2026-01-02T10:00:00Z');
  });
  it('marks every step done once delivered and after-sales', () => {
    expect(timelineSteps(ship({ status: 'DELIVERED' })).every((s) => s.state === 'done')).toBe(true);
    expect(timelineSteps(ship({ status: 'RETURN_REQUESTED' })).every((s) => s.state === 'done')).toBe(true);
  });
  it('shows only reached steps for cancelled shipments', () => {
    const steps = timelineSteps(ship({ status: 'CANCELLED', events: [{ status: 'CONFIRMED', description: 'ok', location: null, occurredAt: '2026-01-01T00:00:00Z' }] }));
    expect(steps.map((s) => s.status)).toEqual(['CONFIRMED']);
  });
  it('shows nothing for unpaid orders', () => {
    expect(timelineSteps(ship({ status: 'PENDING_PAYMENT' }))).toEqual([]);
  });
  it('falls back to shippedAt/deliveredAt', () => {
    const steps = timelineSteps(ship({ status: 'DELIVERED', shippedAt: '2026-01-02T00:00:00Z', deliveredAt: '2026-01-04T00:00:00Z' }));
    expect(steps.find((s) => s.status === 'DELIVERED')?.at).toBe('2026-01-04T00:00:00Z');
  });
});

describe('sortEvents', () => {
  it('sorts oldest first without mutating', () => {
    const ev = [
      { status: null, description: 'b', location: null, occurredAt: '2026-01-02T00:00:00Z' },
      { status: null, description: 'a', location: null, occurredAt: '2026-01-01T00:00:00Z' },
    ];
    expect(sortEvents(ev).map((e) => e.description)).toEqual(['a', 'b']);
    expect(ev[0]?.description).toBe('b');
  });
});

describe('item helpers', () => {
  const items = [
    { id: 'a', canCancel: true },
    { id: 'b', canCancel: false },
    { id: 'c', canCancel: true },
  ] as never[];
  it('groups by shipment and finds leftovers / cancellable', () => {
    const order = { items, shipments: [{ itemIds: ['a', 'b'] }] } as never;
    expect(itemsForShipment(order, { itemIds: ['b'] }).map((i: { id: string }) => i.id)).toEqual(['b']);
    expect(unassignedItems(order).map((i: { id: string }) => i.id)).toEqual(['c']);
    expect(cancellableItems(order).map((i: { id: string }) => i.id)).toEqual(['a', 'c']);
  });
  it('checks the return window', () => {
    const now = new Date('2026-01-10T00:00:00Z').getTime();
    expect(returnWindowOpen({ canReturn: true, returnWindowEndsAt: '2026-01-12T00:00:00Z' }, now)).toBe(true);
    expect(returnWindowOpen({ canReturn: true, returnWindowEndsAt: '2026-01-09T00:00:00Z' }, now)).toBe(false);
    expect(returnWindowOpen({ canReturn: false, returnWindowEndsAt: null }, now)).toBe(false);
  });
  it('builds the invoice URL', () => {
    expect(invoiceHref('o1', 's1')).toBe('/api/v1/orders/o1/shipments/s1/invoice');
  });
});
