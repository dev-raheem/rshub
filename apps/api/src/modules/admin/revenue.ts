import { Prisma } from '../../common/prisma/prisma.service.js';

/**
 * Revenue definition used by every admin report (overview, sales, top lists, customers):
 *
 * An order is a "revenue order" when EITHER
 *   (a) it was paid online and the payment was captured — paymentMethod RAZORPAY and paymentStatus
 *       CAPTURED, PARTIALLY_REFUNDED or REFUNDED (refunded orders were captured first; refunds are
 *       reported separately, so revenue is GROSS of refunds), OR
 *   (b) it is a cash-on-delivery order whose status is not CANCELLED.
 *
 * Order-level revenue is `Order.totalPaise` (items + shipping + COD fee − discounts, GST inclusive).
 * Item-level revenue (top products / sellers / categories) is `OrderItem.netPaise` for items of
 * revenue orders that are not themselves CANCELLED. Dates are bucketed by `Order.placedAt` in IST.
 */
export const CAPTURED_PAYMENT_STATUSES = ['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED'] as const;

export const revenueOrderWhere = {
  OR: [
    { paymentMethod: 'RAZORPAY', paymentStatus: { in: [...CAPTURED_PAYMENT_STATUSES] } },
    { paymentMethod: 'COD', status: { not: 'CANCELLED' } },
  ],
} satisfies Prisma.OrderWhereInput;

/** SQL twin of `revenueOrderWhere`; expects the Order table aliased as `o`. */
export const REVENUE_ORDER_SQL = Prisma.sql`(
  (o."paymentMethod" = 'RAZORPAY' AND o."paymentStatus" IN ('CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED'))
  OR (o."paymentMethod" = 'COD' AND o."status" <> 'CANCELLED')
)`;
