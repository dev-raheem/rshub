import type { OrderStatus } from '@rshub/shared';
import type { Prisma } from '../../generated/prisma/client.js';

/** Response shapes of the commissions module (documented in docs/api/sellers-finance.md). */

export type CommissionStatus = 'PENDING' | 'ELIGIBLE' | 'IN_PAYOUT' | 'PAID' | 'REVERSED';
export const COMMISSION_STATUSES: readonly CommissionStatus[] = ['PENDING', 'ELIGIBLE', 'IN_PAYOUT', 'PAID', 'REVERSED'];

export interface CommissionRuleView {
  id: string;
  scope: 'DEFAULT' | 'CATEGORY' | 'SELLER' | 'SELLER_CATEGORY';
  categoryId: string | null;
  categoryName: string | null;
  sellerId: string | null;
  sellerName: string | null;
  rateBps: number;
  fixedFeePaise: number;
  isActive: boolean;
  note: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}

/** One settlement line = the Commission snapshot of one order item. */
export interface CommissionLineView {
  id: string;
  orderItemId: string;
  orderId: string;
  orderNumber: string;
  itemTitle: string;
  variantTitle: string | null;
  sku: string;
  quantity: number;
  itemStatus: OrderStatus;
  sellerId: string;
  sellerName: string;
  rateBps: number;
  grossPaise: number;
  commissionPaise: number;
  fixedFeePaise: number;
  gstOnFeesPaise: number;
  tcsPaise: number;
  tdsPaise: number;
  netPayablePaise: number;
  status: CommissionStatus;
  /** when the line becomes payable (delivery + return window); null until delivered */
  eligibleAt: string | null;
  deliveredAt: string | null;
  payoutId: string | null;
  payoutReference: string | null;
  createdAt: string;
}

export interface CommissionTotals {
  count: number;
  grossPaise: number;
  commissionPaise: number;
  fixedFeePaise: number;
  gstOnFeesPaise: number;
  tcsPaise: number;
  tdsPaise: number;
  netPayablePaise: number;
}

export interface CommissionStatusBucket {
  status: CommissionStatus;
  count: number;
  grossPaise: number;
  netPayablePaise: number;
}

/** GET /seller/commission-report (JSON). Totals exclude REVERSED lines (cancelled/returned items). */
export interface SellerCommissionReport {
  from: string;
  to: string;
  totals: CommissionTotals;
  reversed: { count: number; grossPaise: number };
  byStatus: CommissionStatusBucket[];
}

/** GET /admin/commissions/summary. Totals exclude REVERSED lines. */
export interface PlatformCommissionSummary {
  from: string;
  to: string;
  totals: CommissionTotals;
  /** commission + fixed fees (platform revenue before GST) */
  platformRevenuePaise: number;
  gstOnFeesPaise: number;
  tcsCollectedPaise: number;
  tdsCollectedPaise: number;
  reversed: { count: number; grossPaise: number };
  byStatus: CommissionStatusBucket[];
  sellerCount: number;
}

export const commissionLineSelect = {
  id: true,
  orderItemId: true,
  sellerId: true,
  rateBps: true,
  grossPaise: true,
  commissionPaise: true,
  fixedFeePaise: true,
  gstOnFeesPaise: true,
  tcsPaise: true,
  tdsPaise: true,
  netPayablePaise: true,
  status: true,
  eligibleAt: true,
  payoutId: true,
  createdAt: true,
  seller: { select: { storeName: true } },
  payout: { select: { reference: true } },
  orderItem: {
    select: {
      orderId: true,
      title: true,
      variantTitle: true,
      sku: true,
      quantity: true,
      status: true,
      deliveredAt: true,
      order: { select: { orderNumber: true } },
    },
  },
} satisfies Prisma.CommissionSelect;

export type CommissionLineRow = Prisma.CommissionGetPayload<{ select: typeof commissionLineSelect }>;

export function toCommissionLine(c: CommissionLineRow): CommissionLineView {
  return {
    id: c.id,
    orderItemId: c.orderItemId,
    orderId: c.orderItem.orderId,
    orderNumber: c.orderItem.order.orderNumber,
    itemTitle: c.orderItem.title,
    variantTitle: c.orderItem.variantTitle,
    sku: c.orderItem.sku,
    quantity: c.orderItem.quantity,
    itemStatus: c.orderItem.status as OrderStatus,
    sellerId: c.sellerId,
    sellerName: c.seller.storeName,
    rateBps: c.rateBps,
    grossPaise: c.grossPaise,
    commissionPaise: c.commissionPaise,
    fixedFeePaise: c.fixedFeePaise,
    gstOnFeesPaise: c.gstOnFeesPaise,
    tcsPaise: c.tcsPaise,
    tdsPaise: c.tdsPaise,
    netPayablePaise: c.netPayablePaise,
    status: c.status,
    eligibleAt: c.eligibleAt?.toISOString() ?? null,
    deliveredAt: c.orderItem.deliveredAt?.toISOString() ?? null,
    payoutId: c.payoutId,
    payoutReference: c.payout?.reference ?? null,
    createdAt: c.createdAt.toISOString(),
  };
}

/** Shape of `prisma.commission.groupBy({ by: ['status'], _count: { _all: true }, _sum: {...} })` rows. */
export interface CommissionStatusGroup {
  status: CommissionStatus;
  _count: { _all: number };
  _sum: {
    grossPaise: number | null;
    commissionPaise: number | null;
    fixedFeePaise: number | null;
    gstOnFeesPaise: number | null;
    tcsPaise: number | null;
    tdsPaise: number | null;
    netPayablePaise: number | null;
  };
}

export const commissionSumFields = {
  grossPaise: true,
  commissionPaise: true,
  fixedFeePaise: true,
  gstOnFeesPaise: true,
  tcsPaise: true,
  tdsPaise: true,
  netPayablePaise: true,
} as const;

export function emptyTotals(): CommissionTotals {
  return { count: 0, grossPaise: 0, commissionPaise: 0, fixedFeePaise: 0, gstOnFeesPaise: 0, tcsPaise: 0, tdsPaise: 0, netPayablePaise: 0 };
}

/**
 * Fold per-status sums into report totals. REVERSED lines (cancelled / returned items) are never
 * payable, so they are excluded from the totals and reported separately.
 */
export function foldCommissionGroups(groups: readonly CommissionStatusGroup[]): {
  totals: CommissionTotals;
  reversed: { count: number; grossPaise: number };
  byStatus: CommissionStatusBucket[];
} {
  const totals = emptyTotals();
  const reversed = { count: 0, grossPaise: 0 };
  const byStatus: CommissionStatusBucket[] = COMMISSION_STATUSES.map((status) => ({ status, count: 0, grossPaise: 0, netPayablePaise: 0 }));
  for (const g of groups) {
    const s = g._sum;
    const bucket = byStatus.find((b) => b.status === g.status)!;
    bucket.count += g._count._all;
    bucket.grossPaise += s.grossPaise ?? 0;
    bucket.netPayablePaise += s.netPayablePaise ?? 0;
    if (g.status === 'REVERSED') {
      reversed.count += g._count._all;
      reversed.grossPaise += s.grossPaise ?? 0;
      continue;
    }
    totals.count += g._count._all;
    totals.grossPaise += s.grossPaise ?? 0;
    totals.commissionPaise += s.commissionPaise ?? 0;
    totals.fixedFeePaise += s.fixedFeePaise ?? 0;
    totals.gstOnFeesPaise += s.gstOnFeesPaise ?? 0;
    totals.tcsPaise += s.tcsPaise ?? 0;
    totals.tdsPaise += s.tdsPaise ?? 0;
    totals.netPayablePaise += s.netPayablePaise ?? 0;
  }
  return { totals, reversed, byStatus };
}
