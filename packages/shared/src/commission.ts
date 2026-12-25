import { applyBps } from './money.js';

export type CommissionScope = 'DEFAULT' | 'CATEGORY' | 'SELLER' | 'SELLER_CATEGORY';

export interface CommissionRuleLike {
  id: string;
  scope: CommissionScope;
  rateBps: number;
  fixedFeePaise: number;
  categoryId?: string | null;
  sellerId?: string | null;
  isActive: boolean;
}

/**
 * Resolve the commission rule for an item.
 * Precedence: SELLER_CATEGORY (deepest category) > SELLER > CATEGORY (deepest category) > DEFAULT.
 * `categoryPath` is ordered root → leaf.
 */
export function resolveCommissionRule<T extends CommissionRuleLike>(
  rules: readonly T[],
  sellerId: string,
  categoryPath: readonly string[],
): T | null {
  const active = rules.filter((r) => r.isActive);
  const deepest = (candidates: T[]): T | null => {
    for (let i = categoryPath.length - 1; i >= 0; i--) {
      const hit = candidates.find((r) => r.categoryId === categoryPath[i]);
      if (hit) return hit;
    }
    return null;
  };
  return (
    deepest(active.filter((r) => r.scope === 'SELLER_CATEGORY' && r.sellerId === sellerId)) ??
    active.find((r) => r.scope === 'SELLER' && r.sellerId === sellerId) ??
    deepest(active.filter((r) => r.scope === 'CATEGORY')) ??
    active.find((r) => r.scope === 'DEFAULT') ??
    null
  );
}

export interface SettlementInput {
  /** tax-inclusive amount the customer paid for the line (after any platform coupon) */
  lineTotalPaise: number;
  /** taxable value of the line (for TCS u/s 52, computed on net taxable value) */
  taxablePaise: number;
  rateBps: number;
  fixedFeePaise: number;
  commissionGstRateBps: number;
  tcsRateBps: number;
  tdsRateBps: number;
  /** seller-funded discount reduces seller earnings; platform-funded coupons do not */
  sellerFundedDiscountPaise?: number;
}

export interface Settlement {
  grossPaise: number;
  commissionPaise: number;
  fixedFeePaise: number;
  gstOnFeesPaise: number;
  tcsPaise: number;
  tdsPaise: number;
  netPayablePaise: number;
}

/**
 * Seller settlement for one order line. Commission is charged on the gross selling price
 * (before platform coupons, which the platform funds). Rates are configuration — see COMPLIANCE.md.
 */
export function computeSettlement(i: SettlementInput): Settlement {
  const sellerDiscount = i.sellerFundedDiscountPaise ?? 0;
  const gross = i.lineTotalPaise - sellerDiscount;
  const commission = applyBps(i.lineTotalPaise, i.rateBps);
  const fees = commission + i.fixedFeePaise;
  const gstOnFees = applyBps(fees, i.commissionGstRateBps);
  const tcs = applyBps(i.taxablePaise, i.tcsRateBps);
  const tds = applyBps(i.taxablePaise, i.tdsRateBps);
  const net = gross - fees - gstOnFees - tcs - tds;
  return {
    grossPaise: gross,
    commissionPaise: commission,
    fixedFeePaise: i.fixedFeePaise,
    gstOnFeesPaise: gstOnFees,
    tcsPaise: tcs,
    tdsPaise: tds,
    netPayablePaise: Math.max(0, net),
  };
}
