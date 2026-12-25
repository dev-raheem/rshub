import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { formatINR, type Paginated } from '@rshub/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { CryptoService } from '../../common/crypto/crypto.service.js';
import { AppException, ErrorCode } from '../../common/errors/app-exception.js';
import { paginated, skipTake } from '../../common/http/pagination.js';
import { Prisma, PrismaService } from '../../common/prisma/prisma.service.js';
import { commissionLineSelect, toCommissionLine } from '../commissions/commission-dto.js';
import { addIstDays, istDayStart, optionalIstRange, paiseToRupeeString, toCsv } from '../commissions/finance-utils.js';
import { UTC_NOW, utcTs } from '../commissions/sql.js';
import { SellerEventsService } from '../sellers/seller-events.service.js';
import {
  CANCELLABLE_PAYOUT_STATUSES,
  payoutReference,
  payoutTotals,
  type AdminPayoutDetailView,
  type AdminPayoutView,
  type EligibleSellerSummary,
  type PayoutDetailView,
  type PayoutStatus,
  type PayoutView,
} from './payout-dto.js';
import type { CancelPayoutInput, CreatePayoutInput, EligibleQuery, MarkPaidInput, PayoutListQuery, SellerPayoutListQuery } from './payout-schemas.js';

export const PayoutErrors = {
  SELLER_SUSPENDED: 'SELLER_SUSPENDED',
  SELLER_NOT_APPROVED: ErrorCode.SELLER_NOT_APPROVED,
  NOTHING_ELIGIBLE: 'NOTHING_ELIGIBLE',
  COMMISSIONS_NOT_ELIGIBLE: 'COMMISSIONS_NOT_ELIGIBLE',
  PAYOUT_SELF_APPROVAL: 'PAYOUT_SELF_APPROVAL',
  PAYOUT_SELF_DEALING: 'PAYOUT_SELF_DEALING',
  DUPLICATE_UTR: 'DUPLICATE_UTR',
  INVALID_PAID_AT: 'INVALID_PAID_AT',
  INVALID_PAYOUT_STATUS: 'INVALID_PAYOUT_STATUS',
  DECRYPTION_FAILED: 'DECRYPTION_FAILED',
} as const;

const payoutSelect = {
  id: true,
  reference: true,
  sellerId: true,
  periodStart: true,
  periodEnd: true,
  grossPaise: true,
  commissionPaise: true,
  feesPaise: true,
  taxesPaise: true,
  netPaise: true,
  itemCount: true,
  status: true,
  createdById: true,
  approvedById: true,
  approvedAt: true,
  paidAt: true,
  utrReference: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
  seller: { select: { storeName: true } },
} satisfies Prisma.SellerPayoutSelect;
type PayoutRow = Prisma.SellerPayoutGetPayload<{ select: typeof payoutSelect }>;

const bankSelect = { userId: true, status: true, bankAccountHolder: true, bankAccountMasked: true, bankIfsc: true, bankName: true } satisfies Prisma.SellerSelect;

function toView(p: PayoutRow): PayoutView {
  return {
    id: p.id,
    reference: p.reference,
    sellerId: p.sellerId,
    sellerName: p.seller.storeName,
    periodStart: p.periodStart.toISOString(),
    periodEnd: p.periodEnd.toISOString(),
    grossPaise: p.grossPaise,
    commissionPaise: p.commissionPaise,
    feesPaise: p.feesPaise,
    taxesPaise: p.taxesPaise,
    netPaise: p.netPaise,
    itemCount: p.itemCount,
    status: p.status,
    approvedAt: p.approvedAt?.toISOString() ?? null,
    paidAt: p.paidAt?.toISOString() ?? null,
    utrReference: p.utrReference,
    notes: p.notes,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

/** Item statuses after which a settlement line can never be paid (cancelled, returned, refunded). */
const REVERSING_ITEM_STATUSES: readonly string[] = ['CANCELLED', 'RETURNED', 'REFUND_INITIATED', 'REFUNDED'];
const MAX_CLOCK_SKEW_MS = 5 * 60_000;

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

/**
 * Seller payouts with maker-checker control:
 *   create (payouts.create) → PENDING_APPROVAL → approve by a DIFFERENT user (payouts.approve) → APPROVED
 *   → mark-paid with bank UTR → PAID. Cancel (any non-PAID state) returns lines to ELIGIBLE.
 * A commission line can never be in two payouts: it is claimed with a single conditional UPDATE
 * (status ELIGIBLE → IN_PAYOUT) inside the creating transaction; concurrent creators skip claimed rows.
 */
@Injectable()
export class PayoutsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly crypto: CryptoService,
    private readonly events: SellerEventsService,
  ) {}

  // ── reads ────────────────────────────────────────────────────────────────
  async eligible(q: EligibleQuery): Promise<Paginated<EligibleSellerSummary>> {
    const groups = await this.prisma.commission.groupBy({
      by: ['sellerId'],
      where: { status: 'ELIGIBLE' },
      _count: { _all: true },
      _sum: { grossPaise: true, commissionPaise: true, fixedFeePaise: true, gstOnFeesPaise: true, tcsPaise: true, tdsPaise: true, netPayablePaise: true },
      _min: { eligibleAt: true },
    });
    groups.sort((a, b) => (b._sum.netPayablePaise ?? 0) - (a._sum.netPayablePaise ?? 0) || a.sellerId.localeCompare(b.sellerId));
    const { skip, take } = skipTake(q);
    const page = groups.slice(skip, skip + take);
    const sellers = await this.prisma.seller.findMany({
      where: { id: { in: page.map((g) => g.sellerId) } },
      select: { id: true, storeName: true, status: true },
    });
    const sellerOf = new Map(sellers.map((s) => [s.id, s]));
    return paginated(
      page.map((g) => {
        const s = sellerOf.get(g.sellerId);
        const sum = g._sum;
        return {
          sellerId: g.sellerId,
          sellerName: s?.storeName ?? '',
          sellerStatus: s?.status ?? 'UNKNOWN',
          payable: s?.status === 'APPROVED',
          count: g._count._all,
          grossPaise: sum.grossPaise ?? 0,
          commissionPaise: sum.commissionPaise ?? 0,
          feesPaise: (sum.fixedFeePaise ?? 0) + (sum.gstOnFeesPaise ?? 0),
          taxesPaise: (sum.tcsPaise ?? 0) + (sum.tdsPaise ?? 0),
          netPaise: sum.netPayablePaise ?? 0,
          oldestEligibleAt: g._min.eligibleAt?.toISOString() ?? null,
        };
      }),
      groups.length,
      q,
    );
  }

  private async withActors(rows: PayoutRow[]): Promise<AdminPayoutView[]> {
    const ids = [...new Set(rows.flatMap((r) => [r.createdById, r.approvedById]).filter((x): x is string => !!x))];
    const users = ids.length ? await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
    const userOf = new Map(users.map((u) => [u.id, u]));
    return rows.map((r) => ({
      ...toView(r),
      createdBy: userOf.get(r.createdById) ?? null,
      approvedBy: r.approvedById ? (userOf.get(r.approvedById) ?? null) : null,
    }));
  }

  async adminList(q: PayoutListQuery): Promise<Paginated<AdminPayoutView>> {
    const createdAt = optionalIstRange(q);
    const where: Prisma.SellerPayoutWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.sellerId ? { sellerId: q.sellerId } : {}),
      ...(q.reference ? { reference: { startsWith: q.reference } } : {}),
      ...(createdAt ? { createdAt } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.sellerPayout.findMany({ where, select: payoutSelect, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...skipTake(q) }),
      this.prisma.sellerPayout.count({ where }),
    ]);
    return paginated(await this.withActors(rows), total, q);
  }

  async sellerList(sellerId: string, q: SellerPayoutListQuery): Promise<Paginated<PayoutView>> {
    const where: Prisma.SellerPayoutWhereInput = { sellerId, ...(q.status ? { status: q.status } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.sellerPayout.findMany({ where, select: payoutSelect, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...skipTake(q) }),
      this.prisma.sellerPayout.count({ where }),
    ]);
    return paginated(rows.map(toView), total, q);
  }

  private async lines(payoutId: string) {
    const rows = await this.prisma.commission.findMany({ where: { payoutId }, select: commissionLineSelect, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    return rows.map(toCommissionLine);
  }

  async adminDetail(id: string): Promise<AdminPayoutDetailView> {
    const row = await this.prisma.sellerPayout.findUnique({ where: { id }, select: { ...payoutSelect, seller: { select: { storeName: true, ...bankSelect } } } });
    if (!row) throw AppException.notFound('Payout');
    const [[view], lines] = await Promise.all([this.withActors([row]), this.lines(id)]);
    const s = row.seller;
    return {
      ...view!,
      sellerStatus: s.status,
      bank: { accountHolder: s.bankAccountHolder, accountNumberMasked: s.bankAccountMasked, ifsc: s.bankIfsc, bankName: s.bankName },
      lines,
    };
  }

  /** Seller-scoped detail: another seller's payout is a 404. */
  async sellerDetail(sellerId: string, id: string): Promise<PayoutDetailView> {
    const row = await this.prisma.sellerPayout.findFirst({ where: { id, sellerId }, select: { ...payoutSelect, seller: { select: { storeName: true, ...bankSelect } } } });
    if (!row) throw AppException.notFound('Payout');
    const s = row.seller;
    return {
      ...toView(row),
      bank: { accountHolder: s.bankAccountHolder, accountNumberMasked: s.bankAccountMasked, ifsc: s.bankIfsc, bankName: s.bankName },
      lines: await this.lines(id),
    };
  }

  async exportCsv(id: string, actorId: string): Promise<{ filename: string; csv: string }> {
    const detail = await this.adminDetail(id);
    const r = paiseToRupeeString;
    const header = [
      'Payout reference', 'Payout status', 'Seller', 'Order number', 'Item', 'SKU', 'Qty', 'Commission rate (%)',
      'Gross (INR)', 'Commission (INR)', 'Fixed fee (INR)', 'GST on fees (INR)', 'TCS (INR)', 'TDS (INR)', 'Net payable (INR)',
      'Delivered at (UTC)', 'Eligible at (UTC)',
    ];
    const rows = detail.lines.map((l) => [
      detail.reference, detail.status, detail.sellerName, l.orderNumber, l.variantTitle ? `${l.itemTitle} (${l.variantTitle})` : l.itemTitle, l.sku, l.quantity,
      (l.rateBps / 100).toFixed(2), r(l.grossPaise), r(l.commissionPaise), r(l.fixedFeePaise), r(l.gstOnFeesPaise), r(l.tcsPaise), r(l.tdsPaise),
      r(l.netPayablePaise), l.deliveredAt, l.eligibleAt,
    ]);
    rows.push([
      detail.reference, detail.status, detail.sellerName, 'TOTAL', `Bank: ${detail.bank.bankName} ${detail.bank.accountNumberMasked} (${detail.bank.ifsc})`, '', detail.itemCount, '',
      r(detail.grossPaise), r(detail.commissionPaise), '', '', '', '', r(detail.netPaise), '', '',
    ]);
    await this.audit.record({ action: 'payout.export', entityType: 'SellerPayout', entityId: id, after: { reference: detail.reference, lines: detail.lines.length }, actorId });
    return { filename: `${detail.reference}.csv`, csv: toCsv(header, rows) };
  }

  // ── writes ───────────────────────────────────────────────────────────────
  async create(actorId: string, input: CreatePayoutInput): Promise<AdminPayoutDetailView> {
    const seller = await this.prisma.seller.findUnique({ where: { id: input.sellerId }, select: { id: true, userId: true, status: true } });
    if (!seller) throw AppException.notFound('Seller');
    if (seller.userId === actorId) {
      throw AppException.forbidden('You cannot create a payout to your own seller account.', PayoutErrors.PAYOUT_SELF_DEALING);
    }
    if (seller.status === 'SUSPENDED') {
      throw AppException.conflict('This seller is suspended. Payouts are on hold until the account is reinstated.', PayoutErrors.SELLER_SUSPENDED);
    }
    if (seller.status !== 'APPROVED') throw AppException.conflict('Payouts can only be created for approved sellers.', PayoutErrors.SELLER_NOT_APPROVED);
    const ids = input.commissionIds ? [...new Set(input.commissionIds)] : null;
    const eligibleBefore = input.upToDate ? istDayStart(addIstDays(input.upToDate, 1)) : null;

    for (let attempt = 0; ; attempt++) {
      try {
        const payoutId = await this.prisma.$transaction(async (tx) => {
          // Serialise payout creation per seller (released at commit/rollback). Concurrent creators
          // queue here instead of racing for row locks; the conditional UPDATE below is still the
          // invariant that makes double-claiming impossible.
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`payouts:create:${seller.id}`}))`;
          const now = new Date();
          const payout = await tx.sellerPayout.create({
            data: {
              reference: payoutReference(now, randomBytes(6)),
              sellerId: seller.id,
              periodStart: now,
              periodEnd: now,
              grossPaise: 0,
              commissionPaise: 0,
              feesPaise: 0,
              taxesPaise: 0,
              netPaise: 0,
              itemCount: 0,
              status: 'PENDING_APPROVAL',
              createdById: actorId,
              notes: input.notes ?? null,
            },
            select: { id: true, reference: true },
          });
          // Atomic claim: rows another transaction claimed first no longer match status = 'ELIGIBLE'
          // (Postgres re-checks the WHERE clause after waiting on the row lock).
          const claimed = await tx.$executeRaw`
            UPDATE "Commission"
            SET "status" = 'IN_PAYOUT', "payoutId" = ${payout.id}, "updatedAt" = ${UTC_NOW}
            WHERE "sellerId" = ${seller.id}
              AND "status" = 'ELIGIBLE'
              AND EXISTS (SELECT 1 FROM "OrderItem" oi WHERE oi."id" = "Commission"."orderItemId" AND oi."status" = 'DELIVERED')
              ${ids ? Prisma.sql`AND "id" IN (${Prisma.join(ids)})` : Prisma.empty}
              ${eligibleBefore ? Prisma.sql`AND "eligibleAt" < ${utcTs(eligibleBefore)}` : Prisma.empty}`;
          if (claimed === 0) {
            throw AppException.conflict('There are no eligible settlement lines to pay for this seller.', PayoutErrors.NOTHING_ELIGIBLE);
          }
          const lines = await tx.commission.findMany({
            where: { payoutId: payout.id },
            select: { id: true, grossPaise: true, commissionPaise: true, fixedFeePaise: true, gstOnFeesPaise: true, tcsPaise: true, tdsPaise: true, netPayablePaise: true, createdAt: true },
          });
          if (ids && lines.length !== ids.length) {
            const got = new Set(lines.map((l) => l.id));
            throw AppException.conflict(
              'Some selected settlement lines are not eligible for payout (wrong seller, not yet eligible, or already in another payout).',
              PayoutErrors.COMMISSIONS_NOT_ELIGIBLE,
              { notEligible: ids.filter((id) => !got.has(id)) },
            );
          }
          const totals = payoutTotals(lines, now);
          await tx.sellerPayout.update({ where: { id: payout.id }, data: totals });
          await this.audit.record(
            {
              action: 'payout.create',
              entityType: 'SellerPayout',
              entityId: payout.id,
              after: { reference: payout.reference, sellerId: seller.id, status: 'PENDING_APPROVAL', ...totals, commissionIds: lines.map((l) => l.id) },
              actorId,
            },
            tx,
          );
          return payout.id;
        });
        return this.adminDetail(payoutId);
      } catch (err) {
        // reference collision (random suffix) — retry with a new one
        if (isUniqueViolation(err) && attempt < 3) continue;
        throw err;
      }
    }
  }

  private async load(id: string) {
    const p = await this.prisma.sellerPayout.findUnique({
      where: { id },
      select: {
        id: true, reference: true, status: true, createdById: true, approvedAt: true, netPaise: true, sellerId: true, notes: true,
        seller: { select: { userId: true, status: true } },
      },
    });
    if (!p) throw AppException.notFound('Payout');
    return p;
  }

  private invalidStatus(status: PayoutStatus, action: string, allowed: readonly PayoutStatus[]): AppException {
    return AppException.conflict(
      `Cannot ${action} a payout that is ${status.replace('_', ' ').toLowerCase()}.`,
      PayoutErrors.INVALID_PAYOUT_STATUS,
      { status, allowedFrom: allowed },
    );
  }

  async approve(id: string, actorId: string): Promise<AdminPayoutDetailView> {
    const p = await this.load(id);
    if (p.status !== 'PENDING_APPROVAL') throw this.invalidStatus(p.status, 'approve', ['PENDING_APPROVAL']);
    if (p.createdById === actorId) {
      throw AppException.forbidden('Maker-checker: a payout must be approved by a different user than the one who created it.', PayoutErrors.PAYOUT_SELF_APPROVAL);
    }
    if (p.seller.userId === actorId) {
      throw AppException.forbidden('You cannot approve a payout to your own seller account.', PayoutErrors.PAYOUT_SELF_DEALING);
    }
    if (p.seller.status === 'SUSPENDED') {
      throw AppException.conflict('This seller is suspended. Cancel the payout or reinstate the seller first.', PayoutErrors.SELLER_SUSPENDED);
    }
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.sellerPayout.updateMany({
        where: { id, status: 'PENDING_APPROVAL', createdById: { not: actorId } },
        data: { status: 'APPROVED', approvedById: actorId, approvedAt: new Date() },
      });
      if (res.count === 0) throw this.invalidStatus(p.status, 'approve', ['PENDING_APPROVAL']);
      await this.audit.record(
        { action: 'payout.approve', entityType: 'SellerPayout', entityId: id, before: { status: p.status }, after: { status: 'APPROVED', reference: p.reference }, actorId },
        tx,
      );
    });
    await this.events.notify(p.seller.userId, {
      title: 'Payout approved',
      body: `Your payout ${p.reference} of ${formatINR(p.netPaise)} has been approved and will be transferred to your bank account shortly.`,
      path: `/seller/payouts/${id}`,
      cta: 'View payout',
      data: { payoutId: id },
    });
    return this.adminDetail(id);
  }

  async markPaid(id: string, actorId: string, input: MarkPaidInput): Promise<AdminPayoutDetailView> {
    const p = await this.load(id);
    if (p.status !== 'APPROVED') throw this.invalidStatus(p.status, 'mark as paid', ['APPROVED']);
    const paidAt = input.paidAt ?? new Date();
    // the transfer is executed after approval (maker-checker), so it cannot predate it
    if (p.approvedAt && paidAt.getTime() < p.approvedAt.getTime() - MAX_CLOCK_SKEW_MS) {
      throw AppException.badRequest('paidAt cannot be earlier than the payout approval time.', PayoutErrors.INVALID_PAID_AT, {
        approvedAt: p.approvedAt.toISOString(),
      });
    }
    await this.prisma.$transaction(async (tx) => {
      // one bank transfer (UTR) settles exactly one payout
      const reused = await tx.sellerPayout.findFirst({
        where: { utrReference: input.utrReference, status: 'PAID', id: { not: id } },
        select: { reference: true },
      });
      if (reused) {
        throw AppException.conflict(`This UTR is already recorded against payout ${reused.reference}.`, PayoutErrors.DUPLICATE_UTR, {
          payoutReference: reused.reference,
        });
      }
      const res = await tx.sellerPayout.updateMany({ where: { id, status: 'APPROVED' }, data: { status: 'PAID', paidAt, utrReference: input.utrReference } });
      if (res.count === 0) throw this.invalidStatus(p.status, 'mark as paid', ['APPROVED']);
      const lines = await tx.commission.updateMany({ where: { payoutId: id, status: 'IN_PAYOUT' }, data: { status: 'PAID' } });
      await this.audit.record(
        {
          action: 'payout.mark_paid',
          entityType: 'SellerPayout',
          entityId: id,
          before: { status: p.status },
          after: { status: 'PAID', reference: p.reference, utrReference: input.utrReference, paidAt, linesPaid: lines.count },
          actorId,
        },
        tx,
      );
    });
    await this.events.notify(p.seller.userId, {
      title: 'Payout sent 💸',
      body: `${formatINR(p.netPaise)} for payout ${p.reference} has been transferred to your bank account (UTR ${input.utrReference}).`,
      path: `/seller/payouts/${id}`,
      cta: 'View payout',
      data: { payoutId: id },
    });
    return this.adminDetail(id);
  }

  async cancel(id: string, actorId: string, input: CancelPayoutInput): Promise<AdminPayoutDetailView> {
    const p = await this.load(id);
    if (!CANCELLABLE_PAYOUT_STATUSES.includes(p.status)) throw this.invalidStatus(p.status, 'cancel', CANCELLABLE_PAYOUT_STATUSES);
    const note = `[Cancelled] ${input.reason}`;
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.sellerPayout.updateMany({
        where: { id, status: { in: [...CANCELLABLE_PAYOUT_STATUSES] } },
        data: { status: 'CANCELLED', notes: p.notes ? `${p.notes}\n${note}` : note },
      });
      if (res.count === 0) throw this.invalidStatus(p.status, 'cancel', CANCELLABLE_PAYOUT_STATUSES);
      // Release the lines. Only items still DELIVERED go back to ELIGIBLE: a line whose item was returned,
      // refunded or cancelled while it sat in the payout (the order-state side effects skip IN_PAYOUT
      // lines) is REVERSED, and one with an open return goes back to PENDING (the eligibility job
      // re-promotes it if the return is rejected).
      const released = await tx.commission.findMany({
        where: { payoutId: id, status: 'IN_PAYOUT' },
        select: { id: true, orderItem: { select: { status: true } } },
      });
      const restoredTo: Record<'ELIGIBLE' | 'PENDING' | 'REVERSED', string[]> = { ELIGIBLE: [], PENDING: [], REVERSED: [] };
      for (const c of released) {
        const s = c.orderItem.status;
        restoredTo[s === 'DELIVERED' ? 'ELIGIBLE' : REVERSING_ITEM_STATUSES.includes(s) ? 'REVERSED' : 'PENDING'].push(c.id);
      }
      for (const [status, ids] of Object.entries(restoredTo) as ['ELIGIBLE' | 'PENDING' | 'REVERSED', string[]][]) {
        if (ids.length === 0) continue;
        await tx.commission.updateMany({ where: { id: { in: ids }, payoutId: id, status: 'IN_PAYOUT' }, data: { status, payoutId: null } });
      }
      await this.audit.record(
        {
          action: 'payout.cancel',
          entityType: 'SellerPayout',
          entityId: id,
          before: { status: p.status },
          after: { status: 'CANCELLED', reference: p.reference, reason: input.reason, releasedCommissionIds: released.map((c) => c.id), restoredTo },
          actorId,
        },
        tx,
      );
    });
    if (p.status === 'APPROVED') {
      await this.events.notify(p.seller.userId, {
        title: 'Payout cancelled',
        body: `Payout ${p.reference} was cancelled. The amount will be included in a future payout.`,
        path: '/seller/payouts',
        email: false,
        data: { payoutId: id },
      });
    }
    return this.adminDetail(id);
  }

  /** Full bank account for executing the transfer of an APPROVED payout (payouts.approve; audit-logged). */
  async revealBank(id: string, actorId: string) {
    const p = await this.prisma.sellerPayout.findUnique({
      where: { id },
      select: { id: true, reference: true, status: true, netPaise: true, seller: { select: { bankAccountEncrypted: true, bankAccountHolder: true, bankIfsc: true, bankName: true } } },
    });
    if (!p) throw AppException.notFound('Payout');
    if (p.status !== 'APPROVED') throw this.invalidStatus(p.status, 'reveal bank details for', ['APPROVED']);
    // audit row first (transactional, so a failed write blocks the reveal)
    await this.prisma.$transaction((tx) =>
      this.audit.record({ action: 'payout.reveal_bank', entityType: 'SellerPayout', entityId: id, after: { reference: p.reference }, actorId }, tx),
    );
    let accountNumber: string;
    try {
      accountNumber = this.crypto.decrypt(p.seller.bankAccountEncrypted);
    } catch {
      throw AppException.unprocessable('The stored bank account could not be decrypted. Ask the seller to re-submit it.', PayoutErrors.DECRYPTION_FAILED);
    }
    return {
      payoutId: p.id,
      reference: p.reference,
      amountPaise: p.netPaise,
      accountHolder: p.seller.bankAccountHolder,
      accountNumber,
      ifsc: p.seller.bankIfsc,
      bankName: p.seller.bankName,
    };
  }
}
