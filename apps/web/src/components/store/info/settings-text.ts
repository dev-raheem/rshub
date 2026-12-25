import { formatINR } from '@rshub/shared';
import type { PublicSettings } from '../lib/types';

/** Settings-driven wording for policy pages, with honest fallbacks when settings are unavailable. */
export function policyFacts(s: PublicSettings | null) {
  return {
    freeShipping:
      s && s.freeShippingThresholdPaise > 0
        ? `orders of ${formatINR(s.freeShippingThresholdPaise)} or more`
        : null,
    shippingFee: s ? (s.shippingFeePaise > 0 ? formatINR(s.shippingFeePaise) : 'free') : null,
    returnWindow: s ? `${s.returnWindowDays} day${s.returnWindowDays === 1 ? '' : 's'}` : null,
    returnWindowDays: s?.returnWindowDays ?? null,
    codEnabled: s?.codEnabled ?? null,
    codFee: s && s.codFeePaise > 0 ? formatINR(s.codFeePaise) : null,
    codMax: s && s.codMaxOrderPaise > 0 ? formatINR(s.codMaxOrderPaise) : null,
    onlinePayments: s?.razorpayEnabled ?? null,
  };
}

/** Values that admins have not configured yet are placeholders such as "(configure ...)"; hide them. */
export function configured(v: string | null | undefined): string | null {
  const t = v?.trim();
  if (!t || /configure/i.test(t)) return null;
  return t;
}
