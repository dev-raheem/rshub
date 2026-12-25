import type { CommissionLineView } from '../commissions/commission-dto.js';
import { IST_OFFSET_MS } from '../commissions/finance-utils.js';

/** Response shapes of the payouts module (documented in docs/api/sellers-finance.md). */

export type PayoutStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'PAID' | 'CANCELLED';

export interface PayoutView {
  id: string;
  reference: string;
  sellerId: string;
  sellerName: string;
  /** earliest / latest order confirmation date of the included lines */
  periodStart: string;
  periodEnd: string;
  grossPaise: number;
  commissionPaise: number;
  /** fixed fees + GST on commission and fees */
  feesPaise: number;
  /** TCS + TDS withheld */
  taxesPaise: number;
  netPaise: number;
  itemCount: number;
  status: PayoutStatus;
  approvedAt: string | null;
  paidAt: string | null;
  utrReference: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminPayoutView extends PayoutView {
  createdBy: { id: string; name: string } | null;
  approvedBy: { id: string; name: string } | null;
}

export interface PayoutBankView {
  accountHolder: string;
  accountNumberMasked: string;
  ifsc: string;
  bankName: string;
}

/** GET /seller/payouts/:id */
export interface PayoutDetailView extends PayoutView {
  bank: PayoutBankView;
  /** commission lines settled by this payout (empty once a payout is CANCELLED — its lines return to ELIGIBLE) */
  lines: CommissionLineView[];
}

/** GET /admin/payouts/:id */
export interface AdminPayoutDetailView extends AdminPayoutView {
  bank: PayoutBankView;
  sellerStatus: string;
  lines: CommissionLineView[];
}

/** GET /admin/payouts/eligible */
export interface EligibleSellerSummary {
  sellerId: string;
  sellerName: string;
  sellerStatus: string;
  /** false when the seller is not APPROVED (e.g. SUSPENDED) — payouts are refused */
  payable: boolean;
  count: number;
  grossPaise: number;
  commissionPaise: number;
  feesPaise: number;
  taxesPaise: number;
  netPaise: number;
  oldestEligibleAt: string | null;
}

export interface PayoutLineAmounts {
  grossPaise: number;
  commissionPaise: number;
  fixedFeePaise: number;
  gstOnFeesPaise: number;
  tcsPaise: number;
  tdsPaise: number;
  netPayablePaise: number;
  createdAt: Date;
}

export interface PayoutTotals {
  grossPaise: number;
  commissionPaise: number;
  feesPaise: number;
  taxesPaise: number;
  netPaise: number;
  itemCount: number;
  periodStart: Date;
  periodEnd: Date;
}

/**
 * Payout totals from its claimed lines. Net is the sum of each line's snapshotted netPayablePaise
 * (lines are clamped at ≥ 0 individually, so it can differ from gross − deductions in edge cases).
 */
export function payoutTotals(lines: readonly PayoutLineAmounts[], fallbackDate: Date = new Date()): PayoutTotals {
  let grossPaise = 0;
  let commissionPaise = 0;
  let feesPaise = 0;
  let taxesPaise = 0;
  let netPaise = 0;
  let start: number | null = null;
  let end: number | null = null;
  for (const l of lines) {
    grossPaise += l.grossPaise;
    commissionPaise += l.commissionPaise;
    feesPaise += l.fixedFeePaise + l.gstOnFeesPaise;
    taxesPaise += l.tcsPaise + l.tdsPaise;
    netPaise += l.netPayablePaise;
    const t = l.createdAt.getTime();
    start = start === null ? t : Math.min(start, t);
    end = end === null ? t : Math.max(end, t);
  }
  return {
    grossPaise,
    commissionPaise,
    feesPaise,
    taxesPaise,
    netPaise,
    itemCount: lines.length,
    periodStart: new Date(start ?? fallbackDate.getTime()),
    periodEnd: new Date(end ?? fallbackDate.getTime()),
  };
}

const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Payout reference `PO-YYYYMM-XXXXXX` (IST month + 6 random unambiguous characters). */
export function payoutReference(now: Date, randomBytes: Uint8Array): string {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const ym = `${ist.getUTCFullYear()}${String(ist.getUTCMonth() + 1).padStart(2, '0')}`;
  let suffix = '';
  for (let i = 0; i < 6; i++) suffix += REF_ALPHABET[(randomBytes[i] ?? 0) % REF_ALPHABET.length];
  return `PO-${ym}-${suffix}`;
}

/** Statuses from which a payout can still be cancelled. */
export const CANCELLABLE_PAYOUT_STATUSES: readonly PayoutStatus[] = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED'];
