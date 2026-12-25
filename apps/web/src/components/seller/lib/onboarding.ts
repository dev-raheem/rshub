import type { KycDocType, SellerAccount, SellerDocumentView } from './types';

export type WizardStep = 'business' | 'address' | 'bank' | 'documents' | 'review';
export const WIZARD_STEPS: { key: WizardStep; label: string }[] = [
  { key: 'business', label: 'Business details' },
  { key: 'address', label: 'Pickup address' },
  { key: 'bank', label: 'Bank details' },
  { key: 'documents', label: 'KYC documents' },
  { key: 'review', label: 'Review & submit' },
];

/** Document types required for submission (GST certificate only when a GSTIN was given). */
export function requiredDocTypes(gstin: string | null | undefined): KycDocType[] {
  return gstin ? ['PAN', 'CANCELLED_CHEQUE', 'GSTIN_CERT'] : ['PAN', 'CANCELLED_CHEQUE'];
}

/** Best status of the documents of one type: APPROVED > PENDING > REJECTED > MISSING. */
export function docStatusFor(docs: SellerDocumentView[], type: KycDocType): 'APPROVED' | 'PENDING' | 'REJECTED' | 'MISSING' {
  const of = docs.filter((d) => d.type === type);
  if (of.some((d) => d.status === 'APPROVED')) return 'APPROVED';
  if (of.some((d) => d.status === 'PENDING')) return 'PENDING';
  if (of.some((d) => d.status === 'REJECTED')) return 'REJECTED';
  return 'MISSING';
}

/** Whether the seller may edit onboarding data (bank / documents) right now. */
export function canEditOnboarding(status: SellerAccount['status']): boolean {
  return status === 'DRAFT' || status === 'REJECTED';
}

/** Initial wizard step for a seller: first step that still needs work. */
export function initialStep(account: SellerAccount | null): WizardStep {
  if (!account) return 'business';
  const missing = requiredDocTypes(account.gstin).some((t) => {
    const s = docStatusFor(account.documents, t);
    return s === 'MISSING' || s === 'REJECTED';
  });
  return missing ? 'documents' : 'review';
}

/** Light client-side GSTIN check: the PAN inside a GSTIN (chars 3–12) should match the PAN. */
export function gstinMatchesPan(gstin: string, pan: string): boolean {
  const g = gstin.trim().toUpperCase();
  const p = pan.trim().toUpperCase();
  if (g.length !== 15 || p.length !== 10) return true;
  return g.slice(2, 12) === p;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
