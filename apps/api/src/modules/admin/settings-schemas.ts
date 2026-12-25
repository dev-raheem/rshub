import { DEFAULT_SETTINGS, type SettingKey, zEmail, zGstin } from '@rshub/shared';
import { z } from 'zod';

const paise = z.number().int('Must be a whole number of paise').min(0, 'Must not be negative').max(2_000_000_000);
const bps = z.number().int('Must be a whole number of basis points').min(0, 'Must not be negative').max(10_000, 'At most 10000 bps (100%)');

const grievanceOfficer = z.strictObject({
  name: z.string().trim().min(2).max(120),
  email: zEmail,
  phone: z.string().trim().min(6).max(20).regex(/^[+\d][\d\s-]{5,19}$/, 'Enter a valid phone number'),
  address: z.string().trim().min(5).max(500),
});

const legalEntity = z.strictObject({
  name: z.string().trim().min(2).max(160),
  gstin: z.union([zGstin, z.literal('')]),
  /** CIN for companies, LLPIN for LLPs; empty if not applicable */
  cin: z.string().trim().toUpperCase().max(30).regex(/^[A-Z0-9-]*$/, 'Use letters, digits and hyphens only'),
  address: z.string().trim().min(5).max(500),
});

/**
 * Value schema per platform setting key. Rules: `*Paise` → non-negative integer paise; `*Bps` →
 * integer 0–10000; booleans; `shipping.provider` enum; structured legal/grievance objects.
 */
export const SETTING_SCHEMAS: { [K in SettingKey]: z.ZodType } = {
  'shipping.freeThresholdPaise': paise,
  'shipping.feePaise': paise,
  'shipping.provider': z.enum(['MANUAL', 'SHIPROCKET']),
  'payment.codEnabled': z.boolean(),
  'payment.codFeePaise': paise,
  'payment.codMaxOrderPaise': paise,
  'payment.razorpayEnabled': z.boolean(),
  'tax.tcsRateBps': bps,
  'tax.tdsRateBps': bps,
  'tax.commissionGstRateBps': bps,
  'commission.defaultRateBps': bps,
  'returns.defaultWindowDays': z.number().int().min(0).max(30),
  'platform.grievanceOfficer': grievanceOfficer,
  'platform.legalEntity': legalEntity,
};

export const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS) as SettingKey[];

export function isSettingKey(key: string): key is SettingKey {
  return Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, key);
}

export type SettingParseResult = { ok: true; value: unknown } | { ok: false; issues: { path: string; message: string }[] };

export function parseSettingValue(key: SettingKey, value: unknown): SettingParseResult {
  const r = SETTING_SCHEMAS[key].safeParse(value);
  if (r.success) return { ok: true, value: r.data };
  return {
    ok: false,
    issues: r.error.issues.map((i) => ({ path: ['value', ...i.path.map(String)].join('.'), message: i.message })),
  };
}
