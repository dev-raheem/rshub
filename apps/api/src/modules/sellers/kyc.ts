/**
 * Pure KYC / onboarding rules for seller accounts (no I/O — unit tested in kyc.spec.ts).
 */

export type KycDocType = 'PAN' | 'GSTIN_CERT' | 'CANCELLED_CHEQUE' | 'ADDRESS_PROOF' | 'OTHER';
export type DocStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type SellerStatusValue = 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

export interface KycDocLike {
  type: KycDocType;
  status: DocStatus;
}

/** PAN card and a cancelled cheque (bank proof) always; the GSTIN certificate when a GSTIN is declared. */
export function mandatoryDocTypes(gstin: string | null | undefined): KycDocType[] {
  return gstin ? ['PAN', 'CANCELLED_CHEQUE', 'GSTIN_CERT'] : ['PAN', 'CANCELLED_CHEQUE'];
}

/** Best status for a doc type: APPROVED > PENDING > REJECTED > MISSING. */
export function docTypeStatus(docs: readonly KycDocLike[], type: KycDocType): DocStatus | 'MISSING' {
  const ofType = docs.filter((d) => d.type === type);
  if (ofType.some((d) => d.status === 'APPROVED')) return 'APPROVED';
  if (ofType.some((d) => d.status === 'PENDING')) return 'PENDING';
  if (ofType.some((d) => d.status === 'REJECTED')) return 'REJECTED';
  return 'MISSING';
}

/** Mandatory types without a usable (PENDING or APPROVED) document — blocks submission. */
export function missingForSubmission(docs: readonly KycDocLike[], gstin: string | null | undefined): KycDocType[] {
  return mandatoryDocTypes(gstin).filter((t) => {
    const s = docTypeStatus(docs, t);
    return s === 'MISSING' || s === 'REJECTED';
  });
}

/** Mandatory types without an APPROVED document — blocks admin approval. */
export function notApprovedForApproval(docs: readonly KycDocLike[], gstin: string | null | undefined): KycDocType[] {
  return mandatoryDocTypes(gstin).filter((t) => docTypeStatus(docs, t) !== 'APPROVED');
}

export interface ProfileFields {
  storeName: string;
  legalName: string;
  email: string;
  phone: string;
  panMasked: string;
  pickupLine1: string;
  pickupCity: string;
  pickupState: string;
  pickupPincode: string;
  bankAccountHolder: string;
  bankAccountMasked: string;
  bankIfsc: string;
  bankName: string;
}

export function isProfileComplete(p: ProfileFields): boolean {
  return Object.values(p).every((v) => typeof v === 'string' && v.trim().length > 0);
}

export type ChecklistKey = 'PROFILE_COMPLETE' | 'PAN_DOC' | 'BANK_PROOF' | 'GSTIN_CERT' | 'SUBMITTED' | 'APPROVED';

export interface ChecklistItem {
  key: ChecklistKey;
  label: string;
  done: boolean;
  /** for document items: best document status for that type */
  documentStatus?: DocStatus | 'MISSING';
}

export interface OnboardingChecklist {
  items: ChecklistItem[];
  /** true when the seller may call POST /seller/submit now */
  canSubmit: boolean;
  /** mandatory document types still missing (or only rejected) */
  missingDocuments: KycDocType[];
}

export function buildChecklist(input: {
  status: SellerStatusValue;
  gstin: string | null;
  profile: ProfileFields;
  docs: readonly KycDocLike[];
  approvedAt: Date | null;
}): OnboardingChecklist {
  const { status, gstin, docs } = input;
  const docItem = (key: ChecklistKey, label: string, type: KycDocType): ChecklistItem => {
    const s = docTypeStatus(docs, type);
    return { key, label, done: s === 'PENDING' || s === 'APPROVED', documentStatus: s };
  };
  const profileDone = isProfileComplete(input.profile);
  const items: ChecklistItem[] = [
    { key: 'PROFILE_COMPLETE', label: 'Business, pickup and bank details', done: profileDone },
    docItem('PAN_DOC', 'PAN card', 'PAN'),
    docItem('BANK_PROOF', 'Cancelled cheque / bank proof', 'CANCELLED_CHEQUE'),
  ];
  if (gstin) items.push(docItem('GSTIN_CERT', 'GSTIN registration certificate', 'GSTIN_CERT'));
  items.push(
    { key: 'SUBMITTED', label: 'Submitted for review', done: status === 'PENDING_REVIEW' || status === 'APPROVED' || status === 'SUSPENDED' },
    { key: 'APPROVED', label: 'Approved by RSHUB', done: status === 'APPROVED' || (status === 'SUSPENDED' && !!input.approvedAt) },
  );
  const missingDocuments = missingForSubmission(docs, gstin);
  return {
    items,
    canSubmit: (status === 'DRAFT' || status === 'REJECTED') && profileDone && missingDocuments.length === 0,
    missingDocuments,
  };
}

/** Statuses from which the seller may edit bank details / submit for review themselves. */
export const SELF_EDITABLE_STATUSES: readonly SellerStatusValue[] = ['DRAFT', 'REJECTED'];

/**
 * First free slug among `base`, `base-2`, `base-3`, … given the set of slugs already taken.
 * `base` is truncated so the result always fits the 80-char slug limit.
 */
export function pickSlug(base: string, taken: ReadonlySet<string>): string {
  const root = (base || 'store').slice(0, 72).replace(/-+$/g, '') || 'store';
  if (!taken.has(root)) return root;
  for (let i = 2; i < 10_000; i++) {
    const candidate = `${root}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${root}-${Date.now().toString(36)}`;
}

/** A KYC file key is only acceptable if it was uploaded by this seller via POST /uploads/kyc. */
export function isOwnKycKey(key: string, sellerId: string): boolean {
  const prefix = `kyc/${sellerId}/`;
  return key.startsWith(prefix) && key.length > prefix.length && !key.includes('..') && !key.includes('//') && /^[a-zA-Z0-9/_.-]+$/.test(key);
}
