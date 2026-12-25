import { Injectable } from '@nestjs/common';
import { maskSecret, type Paginated } from '@rshub/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { CryptoService } from '../../common/crypto/crypto.service.js';
import { AppException } from '../../common/errors/app-exception.js';
import { paginated, skipTake } from '../../common/http/pagination.js';
import { PrismaService, type Prisma } from '../../common/prisma/prisma.service.js';
import { StorageService } from '../../common/storage/storage.service.js';
import { buildChecklist, notApprovedForApproval } from './kyc.js';
import { SellerEventsService } from './seller-events.service.js';
import {
  sellerDocumentSelect,
  sellerSafeSelect,
  toDocumentView,
  toSellerProfile,
  type AdminSellerDetail,
  type AdminSellerListItem,
  type AdminSellerStats,
  type SellerDocumentView,
} from './seller-dto.js';
import { SellerErrors } from './seller-onboarding.service.js';
import type { AdminBankUpdateInput, AdminSellerListQuery, DocumentReviewInput, RevealInput } from './seller-schemas.js';

const SIGNED_URL_TTL_SECONDS = 300;
const OPEN_RETURN_STATUSES = ['REQUESTED', 'APPROVED', 'PICKED_UP'] as const;
type Status = 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

/** Admin seller management: listing, KYC review, decisions (approve/reject/suspend/reinstate), bank changes. */
@Injectable()
export class AdminSellersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly events: SellerEventsService,
  ) {}

  async list(q: AdminSellerListQuery): Promise<Paginated<AdminSellerListItem>> {
    const s = q.search;
    // Only phone-like searches ("98765", "+91 98765-43210") match the phone column; stripping the
    // non-digits of "Store 2" would otherwise match every seller whose phone contains a "2".
    const phoneDigits = s && /^[\d\s()+-]+$/.test(s) ? s.replace(/\D/g, '') : '';
    const where: Prisma.SellerWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(s
        ? {
            OR: [
              { storeName: { contains: s, mode: 'insensitive' } },
              { legalName: { contains: s, mode: 'insensitive' } },
              { email: { contains: s, mode: 'insensitive' } },
              { slug: { contains: s.toLowerCase() } },
              { gstin: { contains: s.toUpperCase() } },
              ...(phoneDigits.length >= 4 ? [{ phone: { contains: phoneDigits } }] : []),
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.seller.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        ...skipTake(q),
        select: {
          id: true, userId: true, storeName: true, slug: true, legalName: true, businessType: true, email: true, phone: true,
          gstin: true, status: true, pickupCity: true, pickupState: true, ratingAvg: true, createdAt: true, approvedAt: true,
          _count: { select: { products: { where: { deletedAt: null } } } },
        },
      }),
      this.prisma.seller.count({ where }),
    ]);
    const ids = rows.map((r) => r.id);
    const [active, gmv] = ids.length
      ? await Promise.all([
          this.prisma.product.groupBy({ by: ['sellerId'], where: { sellerId: { in: ids }, status: 'ACTIVE', deletedAt: null }, _count: { _all: true } }),
          this.prisma.orderItem.groupBy({
            by: ['sellerId'],
            where: { sellerId: { in: ids }, status: { not: 'CANCELLED' }, order: { confirmedAt: { not: null } } },
            _sum: { netPaise: true },
          }),
        ])
      : [[], []];
    const activeOf = new Map(active.map((a) => [a.sellerId, a._count._all]));
    const gmvOf = new Map(gmv.map((g) => [g.sellerId, g._sum.netPaise ?? 0]));
    return paginated(
      rows.map((r) => ({
        id: r.id,
        userId: r.userId,
        storeName: r.storeName,
        slug: r.slug,
        legalName: r.legalName,
        businessType: r.businessType,
        email: r.email,
        phone: r.phone,
        gstin: r.gstin,
        status: r.status,
        pickupCity: r.pickupCity,
        pickupState: r.pickupState,
        productCount: r._count.products,
        activeProductCount: activeOf.get(r.id) ?? 0,
        gmvPaise: gmvOf.get(r.id) ?? 0,
        ratingAvg: r.ratingAvg,
        createdAt: r.createdAt.toISOString(),
        approvedAt: r.approvedAt?.toISOString() ?? null,
      })),
      total,
      q,
    );
  }

  async detail(sellerId: string): Promise<AdminSellerDetail> {
    const seller = await this.prisma.seller.findUnique({
      where: { id: sellerId },
      select: { ...sellerSafeSelect, user: { select: { id: true, name: true, email: true, phone: true, status: true } } },
    });
    if (!seller) throw AppException.notFound('Seller');
    const [docs, stats] = await Promise.all([
      this.prisma.sellerDocument.findMany({ where: { sellerId }, select: sellerDocumentSelect, orderBy: { uploadedAt: 'desc' } }),
      this.stats(sellerId),
    ]);
    const { user, ...safe } = seller;
    const profile = toSellerProfile(safe);
    return {
      ...profile,
      approvedById: seller.approvedById,
      user,
      documents: docs.map((d) => ({ ...toDocumentView(d), reviewedById: d.reviewedById })),
      checklist: buildChecklist({
        status: seller.status,
        gstin: seller.gstin,
        approvedAt: seller.approvedAt,
        docs,
        profile: {
          storeName: seller.storeName, legalName: seller.legalName, email: seller.email, phone: seller.phone, panMasked: seller.panMasked,
          pickupLine1: seller.pickupLine1, pickupCity: seller.pickupCity, pickupState: seller.pickupState, pickupPincode: seller.pickupPincode,
          bankAccountHolder: seller.bankAccountHolder, bankAccountMasked: seller.bankAccountMasked, bankIfsc: seller.bankIfsc, bankName: seller.bankName,
        },
      }),
      stats,
    };
  }

  private async stats(sellerId: string): Promise<AdminSellerStats> {
    const [productCount, activeProductCount, sales, openReturns, settlements, paid] = await Promise.all([
      this.prisma.product.count({ where: { sellerId, deletedAt: null } }),
      this.prisma.product.count({ where: { sellerId, deletedAt: null, status: 'ACTIVE' } }),
      this.prisma.$queryRaw<{ orders: number; gmv: bigint }[]>`
        SELECT COUNT(DISTINCT oi."orderId")::int AS orders,
               COALESCE(SUM(oi."netPaise") FILTER (WHERE oi."status" <> 'CANCELLED'), 0)::bigint AS gmv
        FROM "OrderItem" oi JOIN "Order" o ON o."id" = oi."orderId"
        WHERE oi."sellerId" = ${sellerId} AND o."confirmedAt" IS NOT NULL`,
      this.prisma.returnRequest.count({ where: { sellerId, status: { in: [...OPEN_RETURN_STATUSES] } } }),
      this.prisma.commission.groupBy({ by: ['status'], where: { sellerId }, _count: { _all: true }, _sum: { netPayablePaise: true } }),
      this.prisma.sellerPayout.aggregate({ where: { sellerId, status: 'PAID' }, _sum: { netPaise: true } }),
    ]);
    return {
      productCount,
      activeProductCount,
      orderCount: sales[0]?.orders ?? 0,
      gmvPaise: Number(sales[0]?.gmv ?? 0),
      openReturns,
      settlements: settlements.map((g) => ({ status: g.status, count: g._count._all, netPayablePaise: g._sum.netPayablePaise ?? 0 })),
      payoutsPaidPaise: paid._sum.netPaise ?? 0,
    };
  }

  async documentUrl(sellerId: string, docId: string, actorId: string): Promise<{ url: string; expiresAt: string; fileName: string; mimeType: string }> {
    const doc = await this.prisma.sellerDocument.findFirst({ where: { id: docId, sellerId }, select: { id: true, type: true, fileKey: true, fileName: true, mimeType: true } });
    if (!doc) throw AppException.notFound('Document');
    // Write the audit row first, in its own transaction so a failure blocks access (record() without tx only logs).
    await this.prisma.$transaction((tx) =>
      this.audit.record(
        {
          action: 'seller.document_view',
          entityType: 'SellerDocument',
          entityId: doc.id,
          after: { sellerId, type: doc.type, fileName: doc.fileName, expiresInSeconds: SIGNED_URL_TTL_SECONDS },
          actorId,
        },
        tx,
      ),
    );
    const url = await this.storage.signedUrl(doc.fileKey, SIGNED_URL_TTL_SECONDS);
    return { url, expiresAt: new Date(Date.now() + SIGNED_URL_TTL_SECONDS * 1000).toISOString(), fileName: doc.fileName, mimeType: doc.mimeType };
  }

  async reviewDocument(sellerId: string, docId: string, actorId: string, input: DocumentReviewInput): Promise<SellerDocumentView> {
    const doc = await this.prisma.sellerDocument.findFirst({
      where: { id: docId, sellerId },
      select: { id: true, type: true, status: true, reviewNote: true, seller: { select: { userId: true } } },
    });
    if (!doc) throw AppException.notFound('Document');
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.sellerDocument.update({
        where: { id: doc.id },
        data: { status: input.status, reviewNote: input.note ?? null, reviewedById: actorId, reviewedAt: new Date() },
        select: sellerDocumentSelect,
      });
      await this.audit.record(
        {
          action: 'seller.document_review',
          entityType: 'SellerDocument',
          entityId: doc.id,
          before: { sellerId, type: doc.type, status: doc.status, reviewNote: doc.reviewNote },
          after: { sellerId, type: doc.type, status: row.status, reviewNote: row.reviewNote },
          actorId,
        },
        tx,
      );
      return row;
    });
    const label = doc.type.replace(/_/g, ' ').toLowerCase();
    await this.events.notify(doc.seller.userId, input.status === 'APPROVED'
      ? { title: 'KYC document verified', body: `Your ${label} document has been verified.`, path: '/seller/onboarding', data: { documentId: doc.id } }
      : {
          title: 'KYC document rejected',
          body: `Your ${label} document was rejected: ${input.note}`,
          paragraphs: ['Please upload a clear, valid copy from your seller panel.'],
          path: '/seller/onboarding',
          cta: 'Upload again',
          data: { documentId: doc.id },
        });
    return toDocumentView(updated);
  }

  async reveal(sellerId: string, actorId: string, input: RevealInput): Promise<{ field: RevealInput['field']; value: string }> {
    const seller = await this.prisma.seller.findUnique({ where: { id: sellerId }, select: { panEncrypted: true, bankAccountEncrypted: true } });
    if (!seller) throw AppException.notFound('Seller');
    // Log the access BEFORE decrypting so even failed attempts leave a trail; a failed audit write blocks the reveal.
    await this.prisma.$transaction((tx) =>
      this.audit.record(
        { action: 'seller.reveal', entityType: 'Seller', entityId: sellerId, after: { field: input.field, reason: input.reason ?? null }, actorId },
        tx,
      ),
    );
    try {
      return { field: input.field, value: this.crypto.decrypt(input.field === 'pan' ? seller.panEncrypted : seller.bankAccountEncrypted) };
    } catch {
      throw AppException.unprocessable('The stored value could not be decrypted. Ask the seller to re-submit it.', SellerErrors.DECRYPTION_FAILED);
    }
  }

  /** Conditional status transition + audit in one transaction; side-effects after commit. */
  private async transition(
    sellerId: string,
    actorId: string,
    opts: {
      from: Status[];
      to: Status;
      action: string;
      data?: Prisma.SellerUpdateManyMutationInput;
      reason?: string;
      verify?: (tx: Prisma.TransactionClient, seller: { gstin: string | null }) => Promise<void>;
    },
  ): Promise<{ id: string; userId: string; storeName: string; status: Status }> {
    const seller = await this.prisma.seller.findUnique({ where: { id: sellerId }, select: { id: true, userId: true, storeName: true, status: true, gstin: true } });
    if (!seller) throw AppException.notFound('Seller');
    const invalid = () =>
      AppException.conflict(
        `This seller is ${seller.status.replace('_', ' ').toLowerCase()}; the action requires status ${opts.from.join(' or ')}.`,
        SellerErrors.INVALID_SELLER_STATUS,
        { status: seller.status, allowedFrom: opts.from },
      );
    if (!opts.from.includes(seller.status)) throw invalid();
    await this.prisma.$transaction(async (tx) => {
      if (opts.verify) await opts.verify(tx, seller);
      const res = await tx.seller.updateMany({ where: { id: sellerId, status: { in: opts.from } }, data: { status: opts.to, ...(opts.data ?? {}) } });
      if (res.count === 0) throw invalid();
      await this.audit.record(
        {
          action: opts.action,
          entityType: 'Seller',
          entityId: sellerId,
          before: { status: seller.status },
          after: { status: opts.to, ...(opts.reason ? { reason: opts.reason } : {}) },
          actorId,
        },
        tx,
      );
    });
    await this.events.statusChanged(seller, opts.to);
    return { ...seller, status: opts.to };
  }

  async approve(sellerId: string, actorId: string): Promise<AdminSellerDetail> {
    const s = await this.transition(sellerId, actorId, {
      from: ['PENDING_REVIEW'],
      to: 'APPROVED',
      action: 'seller.approve',
      data: { approvedAt: new Date(), approvedById: actorId, rejectionReason: null, suspendedAt: null },
      verify: async (tx, seller) => {
        const docs = await tx.sellerDocument.findMany({ where: { sellerId }, select: { type: true, status: true } });
        const pending = notApprovedForApproval(docs, seller.gstin);
        if (pending.length > 0) {
          throw AppException.unprocessable(
            `Approve every mandatory KYC document first: ${pending.join(', ')}.`,
            SellerErrors.KYC_DOCUMENTS_NOT_APPROVED,
            { pending },
          );
        }
      },
    });
    await this.events.notify(s.userId, {
      title: 'Your seller account is approved 🎉',
      body: `Congratulations! ${s.storeName} is now live on RSHUB. You can start listing products and receiving orders.`,
      path: '/seller/dashboard',
      cta: 'Go to seller dashboard',
    });
    return this.detail(sellerId);
  }

  async reject(sellerId: string, actorId: string, reason: string): Promise<AdminSellerDetail> {
    const s = await this.transition(sellerId, actorId, {
      from: ['PENDING_REVIEW'],
      to: 'REJECTED',
      action: 'seller.reject',
      data: { rejectionReason: reason },
      reason,
    });
    await this.events.notify(s.userId, {
      title: 'Action needed on your seller application',
      body: `We could not approve ${s.storeName} yet. Reason: ${reason}`,
      paragraphs: ['Please fix the issues in your seller panel and submit your application again.'],
      path: '/seller/onboarding',
      cta: 'Update application',
    });
    return this.detail(sellerId);
  }

  async suspend(sellerId: string, actorId: string, reason: string): Promise<AdminSellerDetail> {
    const s = await this.transition(sellerId, actorId, {
      from: ['APPROVED'],
      to: 'SUSPENDED',
      action: 'seller.suspend',
      data: { suspendedAt: new Date(), rejectionReason: reason },
      reason,
    });
    await this.events.notify(s.userId, {
      title: 'Your seller account is suspended',
      body: `${s.storeName} has been suspended and your products are hidden from customers. Reason: ${reason}`,
      paragraphs: ['Contact RSHUB seller support if you believe this is a mistake.'],
      path: '/seller/onboarding',
    });
    return this.detail(sellerId);
  }

  async reinstate(sellerId: string, actorId: string): Promise<AdminSellerDetail> {
    const s = await this.transition(sellerId, actorId, {
      from: ['SUSPENDED'],
      to: 'APPROVED',
      action: 'seller.reinstate',
      data: { suspendedAt: null, rejectionReason: null },
    });
    await this.events.notify(s.userId, {
      title: 'Your seller account is active again',
      body: `${s.storeName} has been reinstated. Your active products are visible to customers again.`,
      path: '/seller/dashboard',
      cta: 'Go to seller dashboard',
    });
    return this.detail(sellerId);
  }

  /** Finance-verified bank change (allowed in any status). */
  async updateBank(sellerId: string, actorId: string, input: AdminBankUpdateInput): Promise<AdminSellerDetail> {
    const before = await this.prisma.seller.findUnique({
      where: { id: sellerId },
      select: { userId: true, bankAccountHolder: true, bankAccountMasked: true, bankIfsc: true, bankName: true },
    });
    if (!before) throw AppException.notFound('Seller');
    const after = {
      bankAccountHolder: input.accountHolder,
      bankAccountMasked: maskSecret(input.accountNumber),
      bankIfsc: input.ifsc,
      bankName: input.bankName,
    };
    await this.prisma.$transaction(async (tx) => {
      await tx.seller.update({ where: { id: sellerId }, data: { ...after, bankAccountEncrypted: this.crypto.encrypt(input.accountNumber) } });
      const { userId: _u, ...prev } = before;
      await this.audit.record(
        { action: 'seller.bank_update_admin', entityType: 'Seller', entityId: sellerId, before: prev, after: { ...after, note: input.note }, actorId },
        tx,
      );
    });
    await this.events.notify(before.userId, {
      title: 'Your payout bank account was changed',
      body: `RSHUB finance updated your payout bank account to ${input.bankName} ${after.bankAccountMasked}.`,
      paragraphs: ['If you did not request this change, contact RSHUB seller support immediately.'],
      path: '/seller/onboarding',
    });
    return this.detail(sellerId);
  }
}
