/**
 * Admin Settings form definition. Each field maps one DEFAULT_SETTINGS key (PUT /admin/settings/:key).
 * Kinds drive the input and the value conversion: paise ↔ rupees, bps ↔ percent.
 */
export type SettingKind = 'paise' | 'bps' | 'boolean' | 'days' | 'provider' | 'grievance' | 'legal';

export interface SettingField {
  key: string;
  label: string;
  kind: SettingKind;
  help?: string;
  /** shown as a "verify with your CA" compliance note */
  taxNote?: boolean;
}

export interface SettingGroup {
  id: 'general' | 'payments' | 'shipping' | 'tax' | 'legal';
  label: string;
  description: string;
  fields: SettingField[];
}

export const SETTING_GROUPS: SettingGroup[] = [
  {
    id: 'general',
    label: 'General',
    description: 'Marketplace defaults applied to new sellers and products.',
    fields: [
      { key: 'commission.defaultRateBps', label: 'Default commission', kind: 'bps', help: 'Used when no category or seller commission rule matches. Existing settlements are never re-priced.' },
      { key: 'returns.defaultWindowDays', label: 'Default return window', kind: 'days', help: 'Days after delivery a customer can request a return (0–30). Products can override it.' },
    ],
  },
  {
    id: 'payments',
    label: 'Payments',
    description: 'Online payments and Cash on Delivery rules shown at checkout.',
    fields: [
      { key: 'payment.razorpayEnabled', label: 'Accept online payments (Razorpay)', kind: 'boolean', help: 'Takes effect only when Razorpay keys are configured (see Integrations).' },
      { key: 'payment.codEnabled', label: 'Accept Cash on Delivery', kind: 'boolean' },
      { key: 'payment.codFeePaise', label: 'COD handling fee', kind: 'paise', help: 'Added to every COD order. Use ₹0 for no fee.' },
      { key: 'payment.codMaxOrderPaise', label: 'Maximum COD order value', kind: 'paise', help: 'Orders above this total must be paid online.' },
    ],
  },
  {
    id: 'shipping',
    label: 'Shipping',
    description: 'Delivery fees and the fulfilment provider.',
    fields: [
      { key: 'shipping.feePaise', label: 'Standard shipping fee', kind: 'paise' },
      { key: 'shipping.freeThresholdPaise', label: 'Free shipping above', kind: 'paise', help: 'Order subtotal at or above which shipping is free.' },
      { key: 'shipping.provider', label: 'Shipping provider', kind: 'provider', help: 'Manual: sellers enter courier and AWB. Shiprocket: AWBs and labels are created automatically (needs credentials).' },
    ],
  },
  {
    id: 'tax',
    label: 'Tax',
    description: 'Statutory deductions applied to seller settlements.',
    fields: [
      { key: 'tax.tcsRateBps', label: 'GST TCS (section 52, CGST Act)', kind: 'bps', taxNote: true, help: 'Collected on the net taxable value of supplies made through RSHUB.' },
      { key: 'tax.tdsRateBps', label: 'Income-tax TDS (section 194-O)', kind: 'bps', taxNote: true, help: 'Deducted from seller settlements by the e-commerce operator.' },
      { key: 'tax.commissionGstRateBps', label: 'GST on commission and fees', kind: 'bps', taxNote: true, help: 'GST charged on RSHUB’s marketplace service fees.' },
    ],
  },
  {
    id: 'legal',
    label: 'Legal',
    description: 'Shown on invoices, the footer and the grievance redressal page (Consumer Protection (E-Commerce) Rules, 2020).',
    fields: [
      { key: 'platform.legalEntity', label: 'Legal entity', kind: 'legal' },
      { key: 'platform.grievanceOfficer', label: 'Grievance officer', kind: 'grievance' },
    ],
  },
];

export interface GrievanceOfficer {
  name: string;
  email: string;
  phone: string;
  address: string;
}

export interface LegalEntity {
  name: string;
  gstin: string;
  cin: string;
  address: string;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

export function asGrievance(v: unknown): GrievanceOfficer {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return { name: str(o.name), email: str(o.email), phone: str(o.phone), address: str(o.address) };
}

export function asLegal(v: unknown): LegalEntity {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return { name: str(o.name), gstin: str(o.gstin), cin: str(o.cin), address: str(o.address) };
}
