import { readAddressSnapshot, toOrderDetail, toOrderSummary, type OrderDetailRow } from './order-view.js';

const at = (iso: string) => new Date(iso);

function item(over: Partial<OrderDetailRow['items'][number]> = {}): OrderDetailRow['items'][number] {
  return {
    id: 'i1', orderId: 'o1', shipmentId: 's1', productId: 'p1', variantId: 'v1', sellerId: 'sel1',
    title: 'Phone', variantTitle: 'Black', imageUrl: 'https://cdn/x.webp', sku: 'SKU1', categoryId: 'c1',
    quantity: 2, unitPricePaise: 10_000, unitMrpPaise: 12_000, lineTotalPaise: 20_000, couponDiscountPaise: 1_000, netPaise: 19_000,
    taxablePaise: 16_102, gstRateBps: 1800, cgstPaise: 1_449, sgstPaise: 1_449, igstPaise: 0, hsnCode: '8517',
    status: 'DELIVERED', isReturnable: true, returnWindowDays: 7, returnWindowEndsAt: at('2026-12-30T00:00:00Z'),
    cancelledAt: null, cancelReason: null, deliveredAt: at('2026-12-23T00:00:00Z'),
    createdAt: at('2026-12-20T00:00:00Z'), updatedAt: at('2026-12-23T00:00:00Z'),
    product: { slug: 'phone' }, seller: { storeName: 'Store' }, returnRequests: [],
    ...over,
  } as OrderDetailRow['items'][number];
}

function order(over: Partial<OrderDetailRow> = {}): OrderDetailRow {
  return {
    id: 'o1', orderNumber: 'RS26122000001X', userId: 'u1', status: 'DELIVERED', paymentMethod: 'RAZORPAY', paymentStatus: 'CAPTURED',
    idempotencyKey: 'k', shippingAddress: { name: 'Asha', phone: '+919876543210', line1: '12 MG Road', city: 'Pune', state: 'MH', pincode: '411001', type: 'HOME', country: 'IN' },
    deliveryState: 'MH', itemsMrpPaise: 24_000, itemsTotalPaise: 20_000, productDiscountPaise: 4_000, couponDiscountPaise: 1_000,
    shippingPaise: 0, codFeePaise: 0, taxIncludedPaise: 2_898, totalPaise: 19_000, couponId: null, couponCode: 'SAVE10', notes: null,
    placedAt: at('2026-12-20T00:00:00Z'), confirmedAt: at('2026-12-20T00:01:00Z'), expiresAt: at('2026-12-20T00:30:00Z'),
    cancelledAt: null, cancelReason: null, deliveredAt: at('2026-12-23T00:00:00Z'),
    createdAt: at('2026-12-20T00:00:00Z'), updatedAt: at('2026-12-23T00:00:00Z'),
    items: [item()],
    shipments: [
      {
        id: 's1', orderId: 'o1', sellerId: 'sel1', status: 'DELIVERED', provider: 'MANUAL', courierName: 'Delhivery', awbCode: 'AWB1',
        trackingUrl: null, providerOrderId: null, providerShipmentId: null, labelUrl: null, weightGrams: null, expectedDeliveryAt: null,
        packedAt: null, shippedAt: at('2026-12-21T00:00:00Z'), deliveredAt: at('2026-12-23T00:00:00Z'), cancelledAt: null,
        createdAt: at('2026-12-20T00:00:00Z'), updatedAt: at('2026-12-23T00:00:00Z'),
        seller: { storeName: 'Store' }, items: [{ id: 'i1' }], invoice: { id: 'inv1' },
        events: [
          { id: 'e1', shipmentId: 's1', status: 'CONFIRMED', description: 'Order confirmed', location: null, source: 'SYSTEM', occurredAt: at('2026-12-20T00:01:00Z'), createdAt: at('2026-12-20T00:01:00Z') },
          { id: 'e2', shipmentId: 's1', status: 'DELIVERED', description: 'Delivered', location: 'Pune', source: 'COURIER', occurredAt: at('2026-12-23T00:00:00Z'), createdAt: at('2026-12-23T00:00:00Z') },
        ],
      },
    ],
    refunds: [],
    ...over,
  } as OrderDetailRow;
}

describe('order view mapping', () => {
  const now = at('2026-12-25T00:00:00Z');

  it('maps a delivered order with return/review eligibility and shipment tracking', () => {
    const d = toOrderDetail(order(), { reviewedProductIds: new Set(), now });
    expect(d.expiresAt).toBeNull(); // only unpaid orders expose the payment deadline
    expect(d.canCancel).toBe(false);
    expect(d.items[0]).toMatchObject({ slug: 'phone', sellerName: 'Store', canCancel: false, canReturn: true, canReview: true, returnWindowEndsAt: '2026-12-30T00:00:00.000Z', returnRequest: null });
    expect(d.shipments[0]).toMatchObject({ itemIds: ['i1'], invoiceAvailable: true, courierName: 'Delhivery' });
    expect(d.shipments[0]!.events.map((e) => e.status)).toEqual(['CONFIRMED', 'DELIVERED']);
    expect(d.shippingAddress).toEqual({ name: 'Asha', phone: '+919876543210', line1: '12 MG Road', line2: null, landmark: null, city: 'Pune', state: 'MH', pincode: '411001', type: 'HOME' });
    expect(d.summary).toMatchObject({ couponCode: 'SAVE10', totalPaise: 19_000 });
  });

  it('closes returns after the window, hides review once reviewed and shows open return requests', () => {
    const late = toOrderDetail(order(), { reviewedProductIds: new Set(['p1']), now: at('2027-01-05T00:00:00Z') });
    expect(late.items[0]).toMatchObject({ canReturn: false, canReview: false });
    const requested = toOrderDetail(
      order({ items: [item({ status: 'RETURN_REQUESTED', returnRequests: [{ id: 'r1', status: 'REQUESTED', reason: 'DAMAGED' }] as never })] }),
      { reviewedProductIds: new Set(), now },
    );
    expect(requested.items[0]).toMatchObject({ canReturn: false, returnRequest: { id: 'r1', status: 'REQUESTED', reason: 'DAMAGED' } });
  });

  it('unpaid online orders: only order-level cancel, and the payment deadline is exposed', () => {
    const d = toOrderDetail(
      order({ status: 'PENDING_PAYMENT', paymentStatus: 'PENDING', items: [item({ status: 'PENDING_PAYMENT', returnWindowEndsAt: null })] }),
      { reviewedProductIds: new Set(), now },
    );
    expect(d.canCancel).toBe(true);
    expect(d.items[0]!.canCancel).toBe(false);
    expect(d.expiresAt).toBe('2026-12-20T00:30:00.000Z');
    const cod = toOrderDetail(order({ status: 'CONFIRMED', paymentMethod: 'COD', items: [item({ status: 'CONFIRMED' })] }), { reviewedProductIds: new Set(), now });
    expect(cod.items[0]!.canCancel).toBe(true);
  });

  it('summarises orders and tolerates malformed address snapshots', () => {
    const s = toOrderSummary({ ...order(), items: [{ title: 'A', imageUrl: null, quantity: 2 }, { title: 'B', imageUrl: 'x', quantity: 1 }] } as never);
    expect(s).toMatchObject({ itemCount: 3, lineCount: 2, previewItems: [{ title: 'A', imageUrl: null }, { title: 'B', imageUrl: 'x' }] });
    expect(readAddressSnapshot(null)).toMatchObject({ name: '', type: 'HOME', line2: null });
  });
});
