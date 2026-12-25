import { Injectable } from '@nestjs/common';
import { ORDER_STATUSES, type OrderStatus } from '@rshub/shared';
import { Prisma, PrismaService } from '../../common/prisma/prisma.service.js';
import type { DateRange } from './ist-dates.js';
import { REVENUE_ORDER_SQL } from './revenue.js';

export interface AnalyticsOverview {
  revenue: { totalPaise: number; todayPaise: number; monthPaise: number };
  orders: { total: number; today: number; pending: number };
  aovPaise: number;
  customers: number;
  sellers: { total: number; pending: number; approved: number; suspended: number };
  products: { active: number; pendingReview: number; outOfStock: number };
  refunds: { pendingCount: number; processedPaise: number };
}

export interface SalesPoint {
  /** first IST day of the bucket, YYYY-MM-DD */
  date: string;
  revenuePaise: number;
  orders: number;
  units: number;
}

export interface TopProductRow {
  productId: string;
  title: string;
  slug: string | null;
  imageUrl: string | null;
  sellerId: string | null;
  storeName: string | null;
  units: number;
  orders: number;
  revenuePaise: number;
}

export interface TopSellerRow {
  sellerId: string;
  storeName: string;
  slug: string;
  status: string;
  units: number;
  orders: number;
  revenuePaise: number;
}

export interface CategoryRevenueRow {
  categoryId: string;
  name: string;
  slug: string;
  units: number;
  orders: number;
  revenuePaise: number;
}

const n = (v: bigint | number | null | undefined): number => Number(v ?? 0);

/** IST timestamp of an Order row, as a naive local timestamp. */
const IST_PLACED_AT = Prisma.sql`((o."placedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')`;

/** `o."placedAt"` within [from 00:00 IST, to+1 00:00 IST). Dates are bound parameters. */
function rangeSql(range: DateRange): Prisma.Sql {
  return Prisma.sql`o."placedAt" >= ((${range.from}::date)::timestamp AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'UTC'
    AND o."placedAt" < (((${range.to}::date) + 1)::timestamp AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'UTC'`;
}

/**
 * Admin dashboards. All money is integer paise; all date boundaries and buckets are IST
 * (Asia/Kolkata), computed in SQL with AT TIME ZONE so the database session time zone is irrelevant.
 * See ./revenue.ts for the revenue definition.
 */
@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(now: Date = new Date()): Promise<AnalyticsOverview> {
    const nowIso = now.toISOString();
    const [revenueRows, statusCounts, customers, sellerGroups, active, pendingReview, outOfStock, pendingRefunds, processed] =
      await Promise.all([
        this.prisma.$queryRaw<{ total: bigint; today: bigint; month: bigint; orders: bigint; orders_today: bigint }[]>`
          WITH b AS (
            SELECT
              (date_trunc('day', ${nowIso}::timestamptz AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'UTC' AS day_start,
              (date_trunc('month', ${nowIso}::timestamptz AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'UTC' AS month_start
          )
          SELECT
            COALESCE(SUM(o."totalPaise"), 0)::bigint AS total,
            COALESCE(SUM(o."totalPaise") FILTER (WHERE o."placedAt" >= b.day_start), 0)::bigint AS today,
            COALESCE(SUM(o."totalPaise") FILTER (WHERE o."placedAt" >= b.month_start), 0)::bigint AS month,
            COUNT(o.id)::bigint AS orders,
            COUNT(o.id) FILTER (WHERE o."placedAt" >= b.day_start)::bigint AS orders_today
          FROM b LEFT JOIN "Order" o ON ${REVENUE_ORDER_SQL}`,
        this.prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
        this.prisma.user.count({ where: { status: { not: 'DELETED' }, roles: { some: { role: { key: 'CUSTOMER' } } } } }),
        this.prisma.seller.groupBy({ by: ['status'], _count: { _all: true } }),
        this.prisma.product.count({ where: { status: 'ACTIVE', deletedAt: null } }),
        this.prisma.product.count({ where: { status: 'PENDING_REVIEW', deletedAt: null } }),
        this.prisma.product.count({ where: { status: 'ACTIVE', deletedAt: null, totalStock: { lte: 0 } } }),
        this.prisma.refund.count({ where: { status: 'PENDING' } }),
        this.prisma.refund.aggregate({ where: { status: 'PROCESSED' }, _sum: { amountPaise: true } }),
      ]);
    const r = revenueRows[0];
    const ordersTotal = n(r?.orders);
    const totalPaise = n(r?.total);
    const statusCount = (s: string[]) => statusCounts.filter((g) => s.includes(g.status)).reduce((a, g) => a + g._count._all, 0);
    const sellerCount = (s?: string) => sellerGroups.filter((g) => !s || g.status === s).reduce((a, g) => a + g._count._all, 0);
    return {
      revenue: { totalPaise, todayPaise: n(r?.today), monthPaise: n(r?.month) },
      orders: { total: ordersTotal, today: n(r?.orders_today), pending: statusCount(['CONFIRMED', 'PROCESSING', 'PACKED']) },
      aovPaise: ordersTotal > 0 ? Math.round(totalPaise / ordersTotal) : 0,
      customers,
      sellers: {
        total: sellerCount(),
        pending: sellerCount('PENDING_REVIEW'),
        approved: sellerCount('APPROVED'),
        suspended: sellerCount('SUSPENDED'),
      },
      products: { active, pendingReview, outOfStock },
      refunds: { pendingCount: pendingRefunds, processedPaise: processed._sum.amountPaise ?? 0 },
    };
  }

  /** Zero-filled revenue/orders/units series bucketed by IST day or month. */
  async sales(range: DateRange, granularity: 'day' | 'month'): Promise<SalesPoint[]> {
    const step = `1 ${granularity}`;
    const rows = await this.prisma.$queryRaw<{ date: string; revenue: bigint; orders: bigint; units: bigint }[]>`
      WITH buckets AS (
        SELECT generate_series(
          date_trunc(${granularity}, (${range.from}::date)::timestamp),
          date_trunc(${granularity}, (${range.to}::date)::timestamp),
          (${step})::interval
        ) AS bucket
      ),
      ro AS (
        SELECT o.id, o."totalPaise", date_trunc(${granularity}, ${IST_PLACED_AT}) AS bucket
        FROM "Order" o
        WHERE ${rangeSql(range)} AND ${REVENUE_ORDER_SQL}
      ),
      oa AS (SELECT bucket, SUM("totalPaise")::bigint AS revenue, COUNT(*)::bigint AS orders FROM ro GROUP BY bucket),
      ua AS (
        SELECT ro.bucket, SUM(oi."quantity")::bigint AS units
        FROM ro JOIN "OrderItem" oi ON oi."orderId" = ro.id
        WHERE oi."status" <> 'CANCELLED'
        GROUP BY ro.bucket
      )
      SELECT to_char(b.bucket, 'YYYY-MM-DD') AS date,
             COALESCE(oa.revenue, 0)::bigint AS revenue,
             COALESCE(oa.orders, 0)::bigint AS orders,
             COALESCE(ua.units, 0)::bigint AS units
      FROM buckets b
      LEFT JOIN oa ON oa.bucket = b.bucket
      LEFT JOIN ua ON ua.bucket = b.bucket
      ORDER BY b.bucket`;
    return rows.map((r) => ({ date: r.date, revenuePaise: n(r.revenue), orders: n(r.orders), units: n(r.units) }));
  }

  async topProducts(range: DateRange, limit: number): Promise<TopProductRow[]> {
    const rows = await this.prisma.$queryRaw<{ product_id: string; title: string; units: bigint; orders: bigint; revenue: bigint }[]>`
      SELECT oi."productId" AS product_id, MAX(oi."title") AS title,
             SUM(oi."quantity")::bigint AS units, COUNT(DISTINCT oi."orderId")::bigint AS orders, SUM(oi."netPaise")::bigint AS revenue
      FROM "OrderItem" oi JOIN "Order" o ON o.id = oi."orderId"
      WHERE ${rangeSql(range)} AND ${REVENUE_ORDER_SQL} AND oi."status" <> 'CANCELLED'
      GROUP BY oi."productId"
      ORDER BY revenue DESC, units DESC, oi."productId"
      LIMIT ${limit}`;
    const products = await this.prisma.product.findMany({
      where: { id: { in: rows.map((r) => r.product_id) } },
      select: {
        id: true, title: true, slug: true, sellerId: true,
        seller: { select: { storeName: true } },
        images: { orderBy: { position: 'asc' }, take: 1, select: { url: true } },
      },
    });
    const byId = new Map(products.map((p) => [p.id, p]));
    return rows.map((r) => {
      const p = byId.get(r.product_id);
      return {
        productId: r.product_id,
        title: p?.title ?? r.title,
        slug: p?.slug ?? null,
        imageUrl: p?.images[0]?.url ?? null,
        sellerId: p?.sellerId ?? null,
        storeName: p?.seller.storeName ?? null,
        units: n(r.units),
        orders: n(r.orders),
        revenuePaise: n(r.revenue),
      };
    });
  }

  async topSellers(range: DateRange, limit: number): Promise<TopSellerRow[]> {
    const rows = await this.prisma.$queryRaw<{ seller_id: string; units: bigint; orders: bigint; revenue: bigint }[]>`
      SELECT oi."sellerId" AS seller_id,
             SUM(oi."quantity")::bigint AS units, COUNT(DISTINCT oi."orderId")::bigint AS orders, SUM(oi."netPaise")::bigint AS revenue
      FROM "OrderItem" oi JOIN "Order" o ON o.id = oi."orderId"
      WHERE ${rangeSql(range)} AND ${REVENUE_ORDER_SQL} AND oi."status" <> 'CANCELLED'
      GROUP BY oi."sellerId"
      ORDER BY revenue DESC, units DESC, oi."sellerId"
      LIMIT ${limit}`;
    const sellers = await this.prisma.seller.findMany({
      where: { id: { in: rows.map((r) => r.seller_id) } },
      select: { id: true, storeName: true, slug: true, status: true },
    });
    const byId = new Map(sellers.map((s) => [s.id, s]));
    return rows.map((r) => {
      const s = byId.get(r.seller_id);
      return {
        sellerId: r.seller_id,
        storeName: s?.storeName ?? '',
        slug: s?.slug ?? '',
        status: s?.status ?? 'UNKNOWN',
        units: n(r.units),
        orders: n(r.orders),
        revenuePaise: n(r.revenue),
      };
    });
  }

  /** Order counts per status (every status present, zero-filled) for orders placed in the range. */
  async ordersByStatus(range: DateRange): Promise<{ status: OrderStatus; count: number }[]> {
    const rows = await this.prisma.$queryRaw<{ status: string; count: bigint }[]>`
      SELECT o."status"::text AS status, COUNT(*)::bigint AS count
      FROM "Order" o WHERE ${rangeSql(range)}
      GROUP BY o."status"`;
    const counts = new Map(rows.map((r) => [r.status, n(r.count)]));
    return ORDER_STATUSES.map((status) => ({ status, count: counts.get(status) ?? 0 }));
  }

  /** Revenue orders split by payment method (both methods present, zero-filled). */
  async paymentMethods(range: DateRange): Promise<{ method: 'RAZORPAY' | 'COD'; orders: number; revenuePaise: number }[]> {
    const rows = await this.prisma.$queryRaw<{ method: string; orders: bigint; revenue: bigint }[]>`
      SELECT o."paymentMethod"::text AS method, COUNT(*)::bigint AS orders, SUM(o."totalPaise")::bigint AS revenue
      FROM "Order" o
      WHERE ${rangeSql(range)} AND ${REVENUE_ORDER_SQL}
      GROUP BY o."paymentMethod"`;
    const byMethod = new Map(rows.map((r) => [r.method, r]));
    return (['RAZORPAY', 'COD'] as const).map((method) => ({
      method,
      orders: n(byMethod.get(method)?.orders),
      revenuePaise: n(byMethod.get(method)?.revenue),
    }));
  }

  /** Item revenue rolled up to top-level categories (every top-level category, zero-filled). */
  async categories(range: DateRange): Promise<CategoryRevenueRow[]> {
    const [rows, roots] = await Promise.all([
      this.prisma.$queryRaw<{ root_id: string; units: bigint; orders: bigint; revenue: bigint }[]>`
        SELECT COALESCE(NULLIF(split_part(c."path", '/', 1), ''), c.id) AS root_id,
               SUM(oi."quantity")::bigint AS units, COUNT(DISTINCT oi."orderId")::bigint AS orders, SUM(oi."netPaise")::bigint AS revenue
        FROM "OrderItem" oi
        JOIN "Order" o ON o.id = oi."orderId"
        JOIN "Category" c ON c.id = oi."categoryId"
        WHERE ${rangeSql(range)} AND ${REVENUE_ORDER_SQL} AND oi."status" <> 'CANCELLED'
        GROUP BY 1`,
      this.prisma.category.findMany({
        where: { parentId: null },
        select: { id: true, name: true, slug: true, sortOrder: true },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
    ]);
    const byRoot = new Map(rows.map((r) => [r.root_id, r]));
    return roots
      .map((c) => {
        const r = byRoot.get(c.id);
        return { categoryId: c.id, name: c.name, slug: c.slug, units: n(r?.units), orders: n(r?.orders), revenuePaise: n(r?.revenue) };
      })
      .sort((a, b) => b.revenuePaise - a.revenuePaise);
  }
}
