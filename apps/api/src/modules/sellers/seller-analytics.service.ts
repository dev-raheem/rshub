import { Injectable } from '@nestjs/common';
import type { OrderStatus } from '@rshub/shared';
import { AppException } from '../../common/errors/app-exception.js';
import { Prisma, PrismaService } from '../../common/prisma/prisma.service.js';
import {
  addIstDays,
  istDateString,
  istDayStart,
  istDaysBetween,
  RangeTooLargeError,
  ratioBps,
  resolveIstRange,
  type IstRange,
} from '../commissions/finance-utils.js';
import { utcTs } from '../commissions/sql.js';

/** Response shapes (documented in docs/api/sellers-finance.md). */
export interface AmountCount {
  count: number;
  amountPaise: number;
}

export interface SellerDashboard {
  generatedAt: string;
  /** IST calendar date the "today" figures refer to */
  today: string;
  ordersToday: number;
  pendingShipments: number;
  revenue: { todayPaise: number; last7DaysPaise: number; last30DaysPaise: number };
  activeProducts: number;
  lowStockVariants: number;
  outOfStockVariants: number;
  rating: { average: number | null; count: number };
  openReturns: number;
  payouts: { pending: AmountCount; eligible: AmountCount; inPayout: AmountCount; paid: AmountCount };
}

export interface SellerAnalytics {
  from: string;
  to: string;
  totals: { revenuePaise: number; orders: number; units: number; averageOrderValuePaise: number };
  series: { date: string; revenuePaise: number; orders: number; units: number }[];
  topProducts: { productId: string; title: string; slug: string; imageUrl: string | null; revenuePaise: number; units: number; orders: number }[];
  ordersByStatus: { status: OrderStatus; orders: number; items: number }[];
  returns: { returnedItems: number; deliveredItems: number; rateBps: number };
  cancellations: { cancelledItems: number; totalItems: number; rateBps: number };
}

const PENDING_SHIPMENT_SQL = Prisma.raw(`'CONFIRMED','PROCESSING','PACKED'`);
const DELIVERED_OR_LATER_SQL = Prisma.raw(`'DELIVERED','RETURN_REQUESTED','RETURN_APPROVED','RETURNED','REFUND_INITIATED','REFUNDED'`);
const RETURNED_SQL = Prisma.raw(`'RETURN_REQUESTED','RETURN_APPROVED','RETURNED','REFUND_INITIATED','REFUNDED'`);
const OPEN_RETURN_STATUSES = ['REQUESTED', 'APPROVED', 'PICKED_UP'] as const;
const IST_DAY_SQL = Prisma.raw(`to_char(date_trunc('day', (oi."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM-DD')`);

const ts = utcTs;

const num = (v: bigint | number | null | undefined): number => Number(v ?? 0);

/**
 * Seller dashboard KPIs and sales analytics. "Sales" are the seller's order items in CONFIRMED orders
 * (Order.confirmedAt set — unpaid/expired online orders are excluded); revenue is Σ OrderItem.netPaise
 * of items that are not CANCELLED. Day buckets are IST calendar days.
 */
@Injectable()
export class SellerAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async dashboard(sellerId: string, now = new Date()): Promise<SellerDashboard> {
    const today = istDateString(now);
    const todayStart = istDayStart(today);
    const d7 = istDayStart(addIstDays(today, -6));
    const d30 = istDayStart(addIstDays(today, -29));

    const [kpis, stock, activeProducts, rating, openReturns, settlements] = await Promise.all([
      this.prisma.$queryRaw<{ ordersToday: number; pendingShipments: number; revToday: bigint; rev7: bigint; rev30: bigint }[]>`
        SELECT
          COUNT(DISTINCT oi."orderId") FILTER (WHERE oi."createdAt" >= ${ts(todayStart)})::int AS "ordersToday",
          COUNT(DISTINCT oi."orderId") FILTER (WHERE oi."status" IN (${PENDING_SHIPMENT_SQL}))::int AS "pendingShipments",
          COALESCE(SUM(oi."netPaise") FILTER (WHERE oi."status" <> 'CANCELLED' AND oi."createdAt" >= ${ts(todayStart)}), 0)::bigint AS "revToday",
          COALESCE(SUM(oi."netPaise") FILTER (WHERE oi."status" <> 'CANCELLED' AND oi."createdAt" >= ${ts(d7)}), 0)::bigint AS "rev7",
          COALESCE(SUM(oi."netPaise") FILTER (WHERE oi."status" <> 'CANCELLED' AND oi."createdAt" >= ${ts(d30)}), 0)::bigint AS "rev30"
        FROM "OrderItem" oi
        JOIN "Order" o ON o."id" = oi."orderId"
        WHERE oi."sellerId" = ${sellerId} AND o."confirmedAt" IS NOT NULL`,
      this.prisma.$queryRaw<{ low: number; out: number }[]>`
        SELECT
          COUNT(*) FILTER (WHERE i."stock" <= i."lowStockThreshold")::int AS "low",
          COUNT(*) FILTER (WHERE i."stock" = 0)::int AS "out"
        FROM "Inventory" i
        JOIN "ProductVariant" v ON v."id" = i."variantId"
        JOIN "Product" p ON p."id" = v."productId"
        WHERE p."sellerId" = ${sellerId} AND p."deletedAt" IS NULL AND p."status" = 'ACTIVE' AND v."isActive" = true`,
      this.prisma.product.count({ where: { sellerId, status: 'ACTIVE', deletedAt: null } }),
      this.prisma.review.aggregate({ where: { status: 'APPROVED', product: { sellerId } }, _avg: { rating: true }, _count: { _all: true } }),
      this.prisma.returnRequest.count({ where: { sellerId, status: { in: [...OPEN_RETURN_STATUSES] } } }),
      this.prisma.commission.groupBy({ by: ['status'], where: { sellerId }, _count: { _all: true }, _sum: { netPayablePaise: true } }),
    ]);
    const k = kpis[0];
    const bucket = (status: string): AmountCount => {
      const g = settlements.find((s) => s.status === status);
      return { count: g?._count._all ?? 0, amountPaise: g?._sum.netPayablePaise ?? 0 };
    };
    const avg = rating._avg.rating;
    return {
      generatedAt: now.toISOString(),
      today,
      ordersToday: k?.ordersToday ?? 0,
      pendingShipments: k?.pendingShipments ?? 0,
      revenue: { todayPaise: num(k?.revToday), last7DaysPaise: num(k?.rev7), last30DaysPaise: num(k?.rev30) },
      activeProducts,
      lowStockVariants: stock[0]?.low ?? 0,
      outOfStockVariants: stock[0]?.out ?? 0,
      rating: { average: avg === null ? null : Math.round(avg * 10) / 10, count: rating._count._all },
      openReturns,
      payouts: { pending: bucket('PENDING'), eligible: bucket('ELIGIBLE'), inPayout: bucket('IN_PAYOUT'), paid: bucket('PAID') },
    };
  }

  async analytics(sellerId: string, q: { from?: string; to?: string }, now = new Date()): Promise<SellerAnalytics> {
    let range: IstRange;
    try {
      range = resolveIstRange(q, { defaultDays: 30, maxDays: 366, now });
    } catch (err) {
      if (err instanceof RangeTooLargeError) throw AppException.badRequest(err.message, 'RANGE_TOO_LARGE');
      throw err;
    }
    const base = Prisma.sql`
      FROM "OrderItem" oi
      JOIN "Order" o ON o."id" = oi."orderId"
      JOIN "Product" p ON p."id" = oi."productId"
      WHERE oi."sellerId" = ${sellerId}
        AND o."confirmedAt" IS NOT NULL
        AND oi."createdAt" >= ${ts(range.start)}
        AND oi."createdAt" < ${ts(range.endExclusive)}`;

    const [series, totals, top, byStatus, rates] = await Promise.all([
      this.prisma.$queryRaw<{ day: string; revenue: bigint; orders: number; units: bigint }[]>`
        SELECT ${IST_DAY_SQL} AS "day",
               COALESCE(SUM(oi."netPaise"), 0)::bigint AS "revenue",
               COUNT(DISTINCT oi."orderId")::int AS "orders",
               COALESCE(SUM(oi."quantity"), 0)::bigint AS "units"
        ${base} AND oi."status" <> 'CANCELLED'
        GROUP BY 1 ORDER BY 1`,
      this.prisma.$queryRaw<{ revenue: bigint; orders: number; units: bigint }[]>`
        SELECT COALESCE(SUM(oi."netPaise"), 0)::bigint AS "revenue",
               COUNT(DISTINCT oi."orderId")::int AS "orders",
               COALESCE(SUM(oi."quantity"), 0)::bigint AS "units"
        ${base} AND oi."status" <> 'CANCELLED'`,
      this.prisma.$queryRaw<{ productId: string; title: string; slug: string; imageUrl: string | null; revenue: bigint; units: bigint; orders: number }[]>`
        SELECT p."id" AS "productId", p."title" AS "title", p."slug" AS "slug", MAX(oi."imageUrl") AS "imageUrl",
               SUM(oi."netPaise")::bigint AS "revenue", SUM(oi."quantity")::bigint AS "units", COUNT(DISTINCT oi."orderId")::int AS "orders"
        ${base} AND oi."status" <> 'CANCELLED'
        GROUP BY p."id", p."title", p."slug"
        ORDER BY "revenue" DESC, "units" DESC, p."id" ASC
        LIMIT 10`,
      this.prisma.$queryRaw<{ status: OrderStatus; orders: number; items: number }[]>`
        SELECT oi."status"::text AS "status", COUNT(DISTINCT oi."orderId")::int AS "orders", COUNT(*)::int AS "items"
        ${base}
        GROUP BY 1 ORDER BY 2 DESC, 1 ASC`,
      this.prisma.$queryRaw<{ total: number; cancelled: number; delivered: number; returned: number }[]>`
        SELECT COUNT(*)::int AS "total",
               COUNT(*) FILTER (WHERE oi."status" = 'CANCELLED')::int AS "cancelled",
               COUNT(*) FILTER (WHERE oi."status" IN (${DELIVERED_OR_LATER_SQL}))::int AS "delivered",
               COUNT(*) FILTER (WHERE oi."status" IN (${RETURNED_SQL}))::int AS "returned"
        ${base}`,
    ]);
    const byDay = new Map(series.map((r) => [r.day, r]));
    const t = totals[0];
    const revenue = num(t?.revenue);
    const orders = t?.orders ?? 0;
    const r = rates[0] ?? { total: 0, cancelled: 0, delivered: 0, returned: 0 };
    return {
      from: range.from,
      to: range.to,
      totals: { revenuePaise: revenue, orders, units: num(t?.units), averageOrderValuePaise: orders > 0 ? Math.round(revenue / orders) : 0 },
      series: istDaysBetween(range.from, range.to).map((date) => {
        const row = byDay.get(date);
        return { date, revenuePaise: num(row?.revenue), orders: row?.orders ?? 0, units: num(row?.units) };
      }),
      topProducts: top.map((p) => ({
        productId: p.productId,
        title: p.title,
        slug: p.slug,
        imageUrl: p.imageUrl,
        revenuePaise: num(p.revenue),
        units: num(p.units),
        orders: p.orders,
      })),
      ordersByStatus: byStatus,
      returns: { returnedItems: r.returned, deliveredItems: r.delivered, rateBps: ratioBps(r.returned, r.delivered) },
      cancellations: { cancelledItems: r.cancelled, totalItems: r.total, rateBps: ratioBps(r.cancelled, r.total) },
    };
  }
}
