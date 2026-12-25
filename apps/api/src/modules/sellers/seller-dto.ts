import type { SellerStatus } from '@rshub/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import { buildChecklist, type DocStatus, type KycDocType, type OnboardingChecklist } from './kyc.js';

/** Response shapes of the sellers module (documented in docs/api/sellers-finance.md). */

export type BusinessType = 'INDIVIDUAL' | 'PROPRIETORSHIP' | 'PARTNERSHIP' | 'LLP' | 'PRIVATE_LIMITED' | 'PUBLIC_LIMITED';

/** Seller profile. PAN and bank account number are ONLY ever returned masked. */
export interface SellerProfileView {
  id: string;
  userId: string;
  storeName: string;
  slug: string;
  legalName: string;
  businessType: BusinessType;
  gstin: string | null;
  panMasked: string;
  email: string;
  phone: string;
  description: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  supportEmail: string | null;
  supportPhone: string | null;
  returnPolicy: string | null;
  pickupAddress: { line1: string; line2: string | null; city: string; state: string; pincode: string };
  bank: { accountHolder: string; accountNumberMasked: string; ifsc: string; bankName: string };
  status: SellerStatus;
  /** latest rejection or suspension reason (null once approved/reinstated) */
  rejectionReason: string | null;
  approvedAt: string | null;
  suspendedAt: string | null;
  ratingAvg: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface SellerDocumentView {
  id: string;
  type: KycDocType;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  status: DocStatus;
  reviewNote: string | null;
  reviewedAt: string | null;
  uploadedAt: string;
}

/** POST /seller/register, GET /seller/me, PATCH /seller/profile, PATCH /seller/bank, POST /seller/submit */
export interface SellerAccountView extends SellerProfileView {
  documents: SellerDocumentView[];
  checklist: OnboardingChecklist;
}

export const sellerDocumentSelect = {
  id: true,
  type: true,
  fileName: true,
  mimeType: true,
  sizeBytes: true,
  status: true,
  reviewNote: true,
  reviewedAt: true,
  reviewedById: true,
  uploadedAt: true,
} satisfies Prisma.SellerDocumentSelect;

export type SellerDocumentRow = Prisma.SellerDocumentGetPayload<{ select: typeof sellerDocumentSelect }>;

/** Every Seller column except the two ciphertexts. */
export const sellerSafeSelect = {
  id: true,
  userId: true,
  storeName: true,
  slug: true,
  legalName: true,
  businessType: true,
  gstin: true,
  panMasked: true,
  email: true,
  phone: true,
  description: true,
  logoUrl: true,
  bannerUrl: true,
  supportEmail: true,
  supportPhone: true,
  returnPolicy: true,
  pickupLine1: true,
  pickupLine2: true,
  pickupCity: true,
  pickupState: true,
  pickupPincode: true,
  bankAccountHolder: true,
  bankAccountMasked: true,
  bankIfsc: true,
  bankName: true,
  status: true,
  rejectionReason: true,
  approvedAt: true,
  approvedById: true,
  suspendedAt: true,
  ratingAvg: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.SellerSelect;

export type SellerSafeRow = Prisma.SellerGetPayload<{ select: typeof sellerSafeSelect }>;

export function toSellerProfile(s: SellerSafeRow): SellerProfileView {
  return {
    id: s.id,
    userId: s.userId,
    storeName: s.storeName,
    slug: s.slug,
    legalName: s.legalName,
    businessType: s.businessType,
    gstin: s.gstin,
    panMasked: s.panMasked,
    email: s.email,
    phone: s.phone,
    description: s.description,
    logoUrl: s.logoUrl,
    bannerUrl: s.bannerUrl,
    supportEmail: s.supportEmail,
    supportPhone: s.supportPhone,
    returnPolicy: s.returnPolicy,
    pickupAddress: { line1: s.pickupLine1, line2: s.pickupLine2, city: s.pickupCity, state: s.pickupState, pincode: s.pickupPincode },
    bank: { accountHolder: s.bankAccountHolder, accountNumberMasked: s.bankAccountMasked, ifsc: s.bankIfsc, bankName: s.bankName },
    status: s.status,
    rejectionReason: s.rejectionReason,
    approvedAt: s.approvedAt?.toISOString() ?? null,
    suspendedAt: s.suspendedAt?.toISOString() ?? null,
    ratingAvg: s.ratingAvg,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
  };
}

export function toDocumentView(d: SellerDocumentRow): SellerDocumentView {
  return {
    id: d.id,
    type: d.type,
    fileName: d.fileName,
    mimeType: d.mimeType,
    sizeBytes: d.sizeBytes,
    status: d.status,
    reviewNote: d.reviewNote,
    reviewedAt: d.reviewedAt?.toISOString() ?? null,
    uploadedAt: d.uploadedAt.toISOString(),
  };
}

export function toSellerAccount(s: SellerSafeRow, docs: SellerDocumentRow[]): SellerAccountView {
  return {
    ...toSellerProfile(s),
    documents: docs.map(toDocumentView),
    checklist: buildChecklist({
      status: s.status,
      gstin: s.gstin,
      approvedAt: s.approvedAt,
      docs,
      profile: {
        storeName: s.storeName,
        legalName: s.legalName,
        email: s.email,
        phone: s.phone,
        panMasked: s.panMasked,
        pickupLine1: s.pickupLine1,
        pickupCity: s.pickupCity,
        pickupState: s.pickupState,
        pickupPincode: s.pickupPincode,
        bankAccountHolder: s.bankAccountHolder,
        bankAccountMasked: s.bankAccountMasked,
        bankIfsc: s.bankIfsc,
        bankName: s.bankName,
      },
    }),
  };
}

// ── admin views ─────────────────────────────────────────────────────────────

export interface AdminSellerListItem {
  id: string;
  userId: string;
  storeName: string;
  slug: string;
  legalName: string;
  businessType: BusinessType;
  email: string;
  phone: string;
  gstin: string | null;
  status: SellerStatus;
  pickupCity: string;
  pickupState: string;
  productCount: number;
  activeProductCount: number;
  /** Σ netPaise of the seller's order items in confirmed orders, excluding cancelled items */
  gmvPaise: number;
  ratingAvg: number | null;
  createdAt: string;
  approvedAt: string | null;
}

export interface AdminSellerDocumentView extends SellerDocumentView {
  reviewedById: string | null;
}

export interface AdminSellerStats {
  productCount: number;
  activeProductCount: number;
  orderCount: number;
  gmvPaise: number;
  openReturns: number;
  settlements: { status: string; count: number; netPayablePaise: number }[];
  payoutsPaidPaise: number;
}

export interface AdminSellerDetail extends SellerProfileView {
  approvedById: string | null;
  user: { id: string; name: string; email: string | null; phone: string | null; status: string };
  documents: AdminSellerDocumentView[];
  checklist: OnboardingChecklist;
  stats: AdminSellerStats;
}
