import { couponUpsertSchema } from '@rshub/shared';
import { isoToIstInput, istInputToIso, paiseToRupeesInput, percentToBps, rupeesInputToPaise, bpsToPercent } from './format';
import type { CouponType, CouponView } from './types';

/**
 * Coupon editor form state. Admins type percentages and rupees; the API stores basis points and
 * paise (PERCENT value = bps, FLAT value = paise, FREE_SHIPPING value = 0).
 */
export interface CouponFormValues {
  code: string;
  description: string;
  type: CouponType;
  percent: string;
  flatRupees: string;
  maxDiscountRupees: string;
  minOrderRupees: string;
  /** datetime-local (IST) */
  startsAt: string;
  endsAt: string;
  usageLimit: string;
  usagePerUser: string;
  firstOrderOnly: boolean;
  categoryIds: string[];
  sellerId: string | null;
  isActive: boolean;
}

export const EMPTY_COUPON_FORM: CouponFormValues = {
  code: '',
  description: '',
  type: 'PERCENT',
  percent: '',
  flatRupees: '',
  maxDiscountRupees: '',
  minOrderRupees: '0',
  startsAt: '',
  endsAt: '',
  usageLimit: '',
  usagePerUser: '1',
  firstOrderOnly: false,
  categoryIds: [],
  sellerId: null,
  isActive: true,
};

export function couponToForm(c: CouponView): CouponFormValues {
  return {
    code: c.code,
    description: c.description ?? '',
    type: c.type,
    percent: c.type === 'PERCENT' ? String(bpsToPercent(c.value)) : '',
    flatRupees: c.type === 'FLAT' ? paiseToRupeesInput(c.value) : '',
    maxDiscountRupees: c.maxDiscountPaise != null ? paiseToRupeesInput(c.maxDiscountPaise) : '',
    minOrderRupees: paiseToRupeesInput(c.minOrderPaise),
    startsAt: isoToIstInput(c.startsAt),
    endsAt: isoToIstInput(c.endsAt),
    usageLimit: c.usageLimit != null ? String(c.usageLimit) : '',
    usagePerUser: String(c.usagePerUser),
    firstOrderOnly: c.firstOrderOnly,
    categoryIds: c.categoryIds,
    sellerId: c.seller?.id ?? null,
    isActive: c.isActive,
  };
}

export interface CouponBody {
  code: string;
  description?: string;
  type: CouponType;
  value: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  startsAt: string | null;
  endsAt: string | null;
  usageLimit: number | null;
  usagePerUser: number;
  firstOrderOnly: boolean;
  categoryIds: string[];
  sellerId: string | null;
  isActive: boolean;
}

export type CouponFormResult = { ok: true; body: CouponBody } | { ok: false; errors: Partial<Record<keyof CouponFormValues, string>> };

function intOrNull(s: string): number | null | 'invalid' {
  const t = s.trim();
  if (t === '') return null;
  return /^\d+$/.test(t) ? Number(t) : 'invalid';
}

/** Convert + validate the form (field-level messages), then re-check with the shared couponUpsertSchema. */
export function couponFormToBody(f: CouponFormValues): CouponFormResult {
  const errors: Partial<Record<keyof CouponFormValues, string>> = {};
  let value = 0;
  if (f.type === 'PERCENT') {
    const bps = percentToBps(f.percent);
    if (bps == null) errors.percent = 'Enter the discount percentage, e.g. 10';
    else if (bps < 1 || bps > 9000) errors.percent = 'Use a percentage between 0.01% and 90%';
    else value = bps;
  } else if (f.type === 'FLAT') {
    const p = rupeesInputToPaise(f.flatRupees);
    if (p == null || p < 100) errors.flatRupees = 'Enter a discount of at least ₹1';
    else value = p;
  }
  let maxDiscountPaise: number | null = null;
  if (f.type !== 'FREE_SHIPPING' && f.maxDiscountRupees.trim() !== '') {
    const p = rupeesInputToPaise(f.maxDiscountRupees);
    if (p == null) errors.maxDiscountRupees = 'Enter an amount in rupees';
    else maxDiscountPaise = p;
  }
  const minOrder = f.minOrderRupees.trim() === '' ? 0 : rupeesInputToPaise(f.minOrderRupees);
  if (minOrder == null) errors.minOrderRupees = 'Enter an amount in rupees';
  const usageLimit = intOrNull(f.usageLimit);
  if (usageLimit === 'invalid' || usageLimit === 0) errors.usageLimit = 'Use a whole number of at least 1, or leave empty for unlimited';
  const perUser = intOrNull(f.usagePerUser);
  if (perUser === 'invalid' || perUser === null || perUser < 1) errors.usagePerUser = 'Use a whole number of at least 1';
  const startsAt = f.startsAt ? istInputToIso(f.startsAt) : null;
  const endsAt = f.endsAt ? istInputToIso(f.endsAt) : null;
  if (f.startsAt && !startsAt) errors.startsAt = 'Enter a valid date and time';
  if (f.endsAt && !endsAt) errors.endsAt = 'Enter a valid date and time';
  if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) errors.endsAt = 'End must be after the start';
  if (Object.keys(errors).length) return { ok: false, errors };

  const body: CouponBody = {
    code: f.code.trim().toUpperCase(),
    ...(f.description.trim() ? { description: f.description.trim() } : {}),
    type: f.type,
    value,
    maxDiscountPaise,
    minOrderPaise: minOrder ?? 0,
    startsAt,
    endsAt,
    usageLimit: usageLimit === 'invalid' ? null : usageLimit,
    usagePerUser: typeof perUser === 'number' ? perUser : 1,
    firstOrderOnly: f.firstOrderOnly,
    categoryIds: f.categoryIds,
    sellerId: f.sellerId,
    isActive: f.isActive,
  };
  const parsed = couponUpsertSchema.safeParse(body);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const path = String(issue.path[0] ?? '');
      const field: keyof CouponFormValues =
        path === 'value' ? (f.type === 'FLAT' ? 'flatRupees' : 'percent') : path === 'maxDiscountPaise' ? 'maxDiscountRupees' : path === 'minOrderPaise' ? 'minOrderRupees' : ((path in f ? path : 'code') as keyof CouponFormValues);
      errors[field] ??= issue.message;
    }
    return { ok: false, errors };
  }
  return { ok: true, body };
}

/** Map API field errors (path from the server) back to form fields. */
export function couponServerField(path: string, type: CouponType): keyof CouponFormValues {
  if (path === 'value') return type === 'FLAT' ? 'flatRupees' : 'percent';
  if (path === 'maxDiscountPaise') return 'maxDiscountRupees';
  if (path === 'minOrderPaise') return 'minOrderRupees';
  if (path.startsWith('categoryIds')) return 'categoryIds';
  return (['code', 'description', 'type', 'startsAt', 'endsAt', 'usageLimit', 'usagePerUser', 'sellerId'] as const).find((k) => k === path) ?? 'code';
}
