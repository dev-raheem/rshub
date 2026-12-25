import { Injectable, Logger } from '@nestjs/common';
import { maskSecret, slugify, type SellerRegisterInput, type sellerProfileUpdateSchema } from '@rshub/shared';
import type { z } from 'zod';
import { AuditService } from '../../common/audit/audit.service.js';
import { UserContextService } from '../../common/auth/user-context.service.js';
import { CryptoService } from '../../common/crypto/crypto.service.js';
import { AppException, ErrorCode } from '../../common/errors/app-exception.js';
import { Prisma, PrismaService } from '../../common/prisma/prisma.service.js';
import { detectFileType, sanitizeFileName } from '../../common/storage/file-validation.js';
import { StorageService } from '../../common/storage/storage.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { isOwnKycKey, missingForSubmission, pickSlug, SELF_EDITABLE_STATUSES } from './kyc.js';
import { SellerEventsService } from './seller-events.service.js';
import {
  sellerDocumentSelect,
  sellerSafeSelect,
  toDocumentView,
  toSellerAccount,
  type SellerAccountView,
  type SellerDocumentView,
} from './seller-dto.js';
import type { AddDocumentInput, SellerBankInput } from './seller-schemas.js';

export const SellerErrors = {
  SELLER_EXISTS: ErrorCode.SELLER_EXISTS,
  GSTIN_TAKEN: 'GSTIN_TAKEN',
  INVALID_SELLER_STATUS: 'INVALID_SELLER_STATUS',
  BANK_CHANGE_LOCKED: 'BANK_CHANGE_LOCKED',
  INVALID_DOCUMENT_KEY: 'INVALID_DOCUMENT_KEY',
  DOCUMENT_EXISTS: 'DOCUMENT_EXISTS',
  DOCUMENT_LOCKED: 'DOCUMENT_LOCKED',
  TOO_MANY_DOCUMENTS: 'TOO_MANY_DOCUMENTS',
  KYC_DOCUMENTS_MISSING: 'KYC_DOCUMENTS_MISSING',
  KYC_DOCUMENTS_NOT_APPROVED: 'KYC_DOCUMENTS_NOT_APPROVED',
  DECRYPTION_FAILED: 'DECRYPTION_FAILED',
} as const;

const MAX_DOCUMENTS = 25;
type ProfileUpdate = z.infer<typeof sellerProfileUpdateSchema>;

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

/** Seller self-service onboarding: registration, profile, bank details, KYC documents, submission. */
@Injectable()
export class SellerOnboardingService {
  private readonly logger = new Logger(SellerOnboardingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly users: UserContextService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
    private readonly events: SellerEventsService,
  ) {}

  async account(sellerId: string): Promise<SellerAccountView> {
    const [seller, docs] = await Promise.all([
      this.prisma.seller.findUnique({ where: { id: sellerId }, select: sellerSafeSelect }),
      this.prisma.sellerDocument.findMany({ where: { sellerId }, select: sellerDocumentSelect, orderBy: { uploadedAt: 'desc' } }),
    ]);
    if (!seller) throw AppException.notFound('Seller account');
    return toSellerAccount(seller, docs);
  }

  async register(userId: string, input: SellerRegisterInput): Promise<SellerAccountView> {
    if (await this.prisma.seller.count({ where: { userId } })) {
      throw AppException.conflict('You already have a seller account.', SellerErrors.SELLER_EXISTS);
    }
    const gstin = input.gstin ?? null;
    if (gstin && (await this.prisma.seller.count({ where: { gstin } }))) {
      throw AppException.conflict('A seller with this GSTIN is already registered.', SellerErrors.GSTIN_TAKEN);
    }
    const panEncrypted = this.crypto.encrypt(input.pan);
    const bankAccountEncrypted = this.crypto.encrypt(input.bank.accountNumber);
    const root = pickSlug(slugify(input.storeName), new Set());

    let sellerId: string | null = null;
    for (let attempt = 0; attempt < 4 && !sellerId; attempt++) {
      try {
        sellerId = await this.prisma.$transaction(async (tx) => {
          const taken = await tx.seller.findMany({ where: { slug: { startsWith: root } }, select: { slug: true } });
          let slug = pickSlug(root, new Set(taken.map((t) => t.slug)));
          if (attempt > 0) slug = `${slug.slice(0, 70)}-${this.crypto.randomDigits(4)}`;
          const created = await tx.seller.create({
            data: {
              userId,
              storeName: input.storeName,
              slug,
              legalName: input.legalName,
              businessType: input.businessType,
              gstin,
              panEncrypted,
              panMasked: maskSecret(input.pan),
              email: input.email,
              phone: input.phone,
              description: input.description ?? null,
              pickupLine1: input.pickupAddress.line1,
              pickupLine2: input.pickupAddress.line2 ?? null,
              pickupCity: input.pickupAddress.city,
              pickupState: input.pickupAddress.state,
              pickupPincode: input.pickupAddress.pincode,
              bankAccountHolder: input.bank.accountHolder,
              bankAccountEncrypted,
              bankAccountMasked: maskSecret(input.bank.accountNumber),
              bankIfsc: input.bank.ifsc,
              bankName: input.bank.bankName,
              status: 'DRAFT',
            },
            select: sellerSafeSelect,
          });
          const role = await tx.role.findUniqueOrThrow({ where: { key: 'SELLER' }, select: { id: true } });
          await tx.userRole.upsert({
            where: { userId_roleId: { userId, roleId: role.id } },
            create: { userId, roleId: role.id },
            update: {},
          });
          await this.audit.record(
            {
              action: 'seller.register',
              entityType: 'Seller',
              entityId: created.id,
              after: {
                storeName: created.storeName,
                slug: created.slug,
                legalName: created.legalName,
                businessType: created.businessType,
                gstin: created.gstin,
                panMasked: created.panMasked,
                bankAccountMasked: created.bankAccountMasked,
                status: created.status,
              },
              actorId: userId,
            },
            tx,
          );
          return created.id;
        });
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
        // work out which unique constraint lost the race
        if (await this.prisma.seller.count({ where: { userId } })) {
          throw AppException.conflict('You already have a seller account.', SellerErrors.SELLER_EXISTS);
        }
        if (gstin && (await this.prisma.seller.count({ where: { gstin } }))) {
          throw AppException.conflict('A seller with this GSTIN is already registered.', SellerErrors.GSTIN_TAKEN);
        }
        // otherwise a concurrent registration took the slug — retry with a suffix
      }
    }
    if (!sellerId) throw AppException.conflict('Could not reserve a store URL. Please try a different store name.');
    await this.users.invalidate(userId);
    return this.account(sellerId);
  }

  async updateProfile(sellerId: string, actorId: string, input: ProfileUpdate): Promise<SellerAccountView> {
    const before = await this.prisma.seller.findUnique({ where: { id: sellerId }, select: sellerSafeSelect });
    if (!before) throw AppException.notFound('Seller account');
    const data: Prisma.SellerUpdateInput = {};
    for (const key of ['storeName', 'description', 'logoUrl', 'bannerUrl', 'supportEmail', 'supportPhone', 'returnPolicy'] as const) {
      if (input[key] !== undefined) (data as Record<string, unknown>)[key] = input[key];
    }
    const changed = Object.keys(data);
    if (changed.length > 0) {
      await this.prisma.$transaction(async (tx) => {
        await tx.seller.update({ where: { id: sellerId }, data });
        await this.audit.record(
          {
            action: 'seller.profile_update',
            entityType: 'Seller',
            entityId: sellerId,
            before: Object.fromEntries(changed.map((k) => [k, before[k as keyof typeof before]])),
            after: data,
            actorId,
          },
          tx,
        );
      });
      // storeName is part of the cached auth context (SessionUser.seller)
      if (input.storeName !== undefined) await this.users.invalidate(before.userId);
    }
    return this.account(sellerId);
  }

  async updateBank(sellerId: string, actorId: string, input: SellerBankInput): Promise<SellerAccountView> {
    const before = await this.prisma.seller.findUnique({
      where: { id: sellerId },
      select: { status: true, bankAccountHolder: true, bankAccountMasked: true, bankIfsc: true, bankName: true },
    });
    if (!before) throw AppException.notFound('Seller account');
    const locked = () =>
      AppException.conflict(
        'Bank details are locked once your account is submitted for review. Contact RSHUB seller support to change them.',
        SellerErrors.BANK_CHANGE_LOCKED,
      );
    if (!SELF_EDITABLE_STATUSES.includes(before.status)) throw locked();
    const after = {
      bankAccountHolder: input.accountHolder,
      bankAccountMasked: maskSecret(input.accountNumber),
      bankIfsc: input.ifsc,
      bankName: input.bankName,
    };
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.seller.updateMany({
        where: { id: sellerId, status: { in: [...SELF_EDITABLE_STATUSES] } },
        data: { ...after, bankAccountEncrypted: this.crypto.encrypt(input.accountNumber) },
      });
      if (res.count === 0) throw locked();
      const { status: _s, ...prev } = before;
      await this.audit.record({ action: 'seller.bank_update', entityType: 'Seller', entityId: sellerId, before: prev, after, actorId }, tx);
    });
    return this.account(sellerId);
  }

  async addDocument(sellerId: string, actorId: string, input: AddDocumentInput): Promise<SellerDocumentView> {
    if (!isOwnKycKey(input.key, sellerId)) {
      throw AppException.badRequest(
        'This file does not belong to your seller account. Upload it with POST /uploads/kyc and use the returned key.',
        SellerErrors.INVALID_DOCUMENT_KEY,
      );
    }
    const [count, duplicate] = await Promise.all([
      this.prisma.sellerDocument.count({ where: { sellerId } }),
      this.prisma.sellerDocument.count({ where: { sellerId, fileKey: input.key } }),
    ]);
    if (duplicate) throw AppException.conflict('This file is already attached to your account.', SellerErrors.DOCUMENT_EXISTS);
    if (count >= MAX_DOCUMENTS) {
      throw AppException.badRequest(`You can attach up to ${MAX_DOCUMENTS} documents. Delete old ones first.`, SellerErrors.TOO_MANY_DOCUMENTS);
    }
    // The file must really exist in PRIVATE storage; trust the stored bytes, not the client's metadata.
    const body = await this.storage.get(input.key, 'private').catch(() => null);
    if (!body) {
      throw AppException.badRequest('We could not find that uploaded file. Please upload it again.', SellerErrors.INVALID_DOCUMENT_KEY);
    }
    const mimeType = detectFileType(body);
    if (!mimeType || mimeType === 'image/gif') throw AppException.badRequest('Upload a PDF, JPEG, PNG or WebP file.', ErrorCode.INVALID_FILE);

    const doc = await this.prisma.$transaction(async (tx) => {
      const created = await tx.sellerDocument.create({
        data: { sellerId, type: input.type, fileKey: input.key, fileName: sanitizeFileName(input.fileName), mimeType, sizeBytes: body.length },
        select: sellerDocumentSelect,
      });
      await this.audit.record(
        { action: 'seller.document_add', entityType: 'SellerDocument', entityId: created.id, after: { sellerId, type: created.type, fileName: created.fileName }, actorId },
        tx,
      );
      return created;
    });
    return toDocumentView(doc);
  }

  async deleteDocument(sellerId: string, actorId: string, docId: string): Promise<void> {
    const doc = await this.prisma.sellerDocument.findFirst({
      where: { id: docId, sellerId },
      select: { id: true, type: true, fileKey: true, fileName: true, status: true, seller: { select: { status: true, approvedAt: true } } },
    });
    if (!doc) throw AppException.notFound('Document');
    if (doc.seller.approvedAt || doc.seller.status === 'APPROVED' || doc.seller.status === 'SUSPENDED') {
      throw AppException.conflict(
        'KYC documents cannot be removed after your account is approved. Contact RSHUB seller support.',
        SellerErrors.DOCUMENT_LOCKED,
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.sellerDocument.delete({ where: { id: doc.id } });
      await this.audit.record(
        { action: 'seller.document_delete', entityType: 'SellerDocument', entityId: doc.id, before: { sellerId, type: doc.type, fileName: doc.fileName, status: doc.status }, actorId },
        tx,
      );
    });
    await this.storage.delete(doc.fileKey, 'private').catch((err: Error) => this.logger.warn(`Could not delete KYC file ${doc.fileKey}: ${err.message}`));
  }

  async submit(sellerId: string, actorId: string): Promise<SellerAccountView> {
    const seller = await this.prisma.seller.findUnique({
      where: { id: sellerId },
      select: { id: true, userId: true, status: true, gstin: true, storeName: true, legalName: true, documents: { select: { type: true, status: true } } },
    });
    if (!seller) throw AppException.notFound('Seller account');
    const wrongStatus = () =>
      AppException.conflict(
        seller.status === 'PENDING_REVIEW'
          ? 'Your application is already under review.'
          : seller.status === 'APPROVED'
            ? 'Your seller account is already approved.'
            : 'Your seller account cannot be submitted in its current state. Contact RSHUB seller support.',
        SellerErrors.INVALID_SELLER_STATUS,
        { status: seller.status },
      );
    if (!SELF_EDITABLE_STATUSES.includes(seller.status)) throw wrongStatus();
    const missing = missingForSubmission(seller.documents, seller.gstin);
    if (missing.length > 0) {
      throw AppException.unprocessable(
        `Upload the mandatory KYC documents before submitting: ${missing.join(', ')}.`,
        SellerErrors.KYC_DOCUMENTS_MISSING,
        { missing },
      );
    }
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.seller.updateMany({
        where: { id: sellerId, status: { in: [...SELF_EDITABLE_STATUSES] } },
        data: { status: 'PENDING_REVIEW', rejectionReason: null },
      });
      if (res.count === 0) throw wrongStatus();
      await this.audit.record(
        { action: 'seller.submit', entityType: 'Seller', entityId: sellerId, before: { status: seller.status }, after: { status: 'PENDING_REVIEW' }, actorId },
        tx,
      );
    });
    await this.events.statusChanged(seller, 'PENDING_REVIEW');
    await this.notifications.notifyAdmins('sellers.manage', {
      type: 'SELLER',
      title: 'Seller KYC awaiting review',
      body: `${seller.storeName} (${seller.legalName}) submitted their KYC documents for review.`,
      data: { sellerId, url: `/admin/sellers/${sellerId}` },
    });
    await this.events.notify(seller.userId, {
      title: 'Application received',
      body: `Thanks! We have received your seller application for ${seller.storeName}. Our team will verify your KYC documents shortly.`,
      path: '/seller/onboarding',
      email: false,
    });
    return this.account(sellerId);
  }
}
