import { Injectable } from '@nestjs/common';
import type { Paginated } from '@rshub/shared';
import { AppException } from '../../common/errors/app-exception.js';
import { paginated, skipTake } from '../../common/http/pagination.js';
import { PrismaService, type Prisma } from '../../common/prisma/prisma.service.js';
import {
  commissionLineSelect,
  commissionSumFields,
  foldCommissionGroups,
  toCommissionLine,
  type CommissionLineView,
  type CommissionStatusGroup,
  type PlatformCommissionSummary,
  type SellerCommissionReport,
} from './commission-dto.js';
import type { CommissionListQuery } from './commission-schemas.js';
import { optionalIstRange, paiseToRupeeString, RangeTooLargeError, resolveIstRange, toCsv, type IstRange } from './finance-utils.js';

const MAX_REPORT_DAYS = 366;
const MAX_CSV_ROWS = 50_000;

function rangeOrThrow(q: { from?: string; to?: string }): IstRange {
  try {
    return resolveIstRange(q, { defaultDays: 30, maxDays: MAX_REPORT_DAYS });
  } catch (err) {
    if (err instanceof RangeTooLargeError) throw AppException.badRequest(err.message, 'RANGE_TOO_LARGE');
    throw err;
  }
}

/** Read side of seller settlements: commission lines, seller reports, platform summary. */
@Injectable()
export class CommissionsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Commission lines. Pass `sellerId` to scope to one seller (seller panel always does). */
  async list(q: CommissionListQuery, scope: { sellerId?: string } = {}): Promise<Paginated<CommissionLineView>> {
    const sellerId = scope.sellerId ?? q.sellerId;
    const createdAt = optionalIstRange(q);
    const where: Prisma.CommissionWhereInput = {
      ...(sellerId ? { sellerId } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(createdAt ? { createdAt } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.commission.findMany({ where, select: commissionLineSelect, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...skipTake(q) }),
      this.prisma.commission.count({ where }),
    ]);
    return paginated(rows.map(toCommissionLine), total, q);
  }

  private async groupByStatus(where: Prisma.CommissionWhereInput): Promise<CommissionStatusGroup[]> {
    const groups = await this.prisma.commission.groupBy({
      by: ['status'],
      where,
      _count: { _all: true },
      _sum: commissionSumFields,
    });
    return groups as unknown as CommissionStatusGroup[];
  }

  /** Seller statement for an IST date range (by order confirmation date). Default: last 30 days. */
  async sellerReport(sellerId: string, q: { from?: string; to?: string }): Promise<SellerCommissionReport> {
    const range = rangeOrThrow(q);
    const where: Prisma.CommissionWhereInput = { sellerId, createdAt: { gte: range.start, lt: range.endExclusive } };
    const folded = foldCommissionGroups(await this.groupByStatus(where));
    return { from: range.from, to: range.to, ...folded };
  }

  /** CSV statement: one row per line plus a TOTAL row (totals exclude REVERSED lines). */
  async sellerReportCsv(sellerId: string, q: { from?: string; to?: string }): Promise<{ filename: string; csv: string }> {
    const range = rangeOrThrow(q);
    const where: Prisma.CommissionWhereInput = { sellerId, createdAt: { gte: range.start, lt: range.endExclusive } };
    const [rows, report] = await Promise.all([
      this.prisma.commission.findMany({ where, select: commissionLineSelect, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: MAX_CSV_ROWS }),
      this.sellerReport(sellerId, q),
    ]);
    const lines = rows.map(toCommissionLine);
    const r = paiseToRupeeString;
    const header = [
      'Date (UTC)', 'Order number', 'Item', 'SKU', 'Qty', 'Item status', 'Settlement status', 'Commission rate (%)',
      'Gross (INR)', 'Commission (INR)', 'Fixed fee (INR)', 'GST on fees (INR)', 'TCS (INR)', 'TDS (INR)', 'Net payable (INR)',
      'Eligible at (UTC)', 'Payout reference',
    ];
    const body = lines.map((l) => [
      l.createdAt, l.orderNumber, l.variantTitle ? `${l.itemTitle} (${l.variantTitle})` : l.itemTitle, l.sku, l.quantity, l.itemStatus, l.status,
      (l.rateBps / 100).toFixed(2), r(l.grossPaise), r(l.commissionPaise), r(l.fixedFeePaise), r(l.gstOnFeesPaise), r(l.tcsPaise), r(l.tdsPaise),
      r(l.netPayablePaise), l.eligibleAt, l.payoutReference,
    ]);
    const t = report.totals;
    body.push([
      `TOTAL ${range.from} to ${range.to} (excl. reversed)`, '', '', '', t.count, '', '', '',
      r(t.grossPaise), r(t.commissionPaise), r(t.fixedFeePaise), r(t.gstOnFeesPaise), r(t.tcsPaise), r(t.tdsPaise), r(t.netPayablePaise), '', '',
    ]);
    return { filename: `rshub-commission-report-${range.from}-to-${range.to}.csv`, csv: toCsv(header, body) };
  }

  /** Platform-wide commission revenue for an IST date range. Default: last 30 days. */
  async platformSummary(q: { from?: string; to?: string }): Promise<PlatformCommissionSummary> {
    const range = rangeOrThrow(q);
    const where: Prisma.CommissionWhereInput = { createdAt: { gte: range.start, lt: range.endExclusive } };
    const [groups, sellers] = await Promise.all([
      this.groupByStatus(where),
      this.prisma.commission.groupBy({ by: ['sellerId'], where: { ...where, status: { not: 'REVERSED' } } }),
    ]);
    const folded = foldCommissionGroups(groups);
    return {
      from: range.from,
      to: range.to,
      totals: folded.totals,
      platformRevenuePaise: folded.totals.commissionPaise + folded.totals.fixedFeePaise,
      gstOnFeesPaise: folded.totals.gstOnFeesPaise,
      tcsCollectedPaise: folded.totals.tcsPaise,
      tdsCollectedPaise: folded.totals.tdsPaise,
      reversed: folded.reversed,
      byStatus: folded.byStatus,
      sellerCount: sellers.length,
    };
  }
}
