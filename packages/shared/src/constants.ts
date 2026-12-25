/** Indian states & union territories with GST state codes (used for place-of-supply / CGST-SGST vs IGST). */
export const INDIAN_STATES = [
  { code: 'AN', gstCode: '35', name: 'Andaman and Nicobar Islands' },
  { code: 'AP', gstCode: '37', name: 'Andhra Pradesh' },
  { code: 'AR', gstCode: '12', name: 'Arunachal Pradesh' },
  { code: 'AS', gstCode: '18', name: 'Assam' },
  { code: 'BR', gstCode: '10', name: 'Bihar' },
  { code: 'CH', gstCode: '04', name: 'Chandigarh' },
  { code: 'CG', gstCode: '22', name: 'Chhattisgarh' },
  { code: 'DH', gstCode: '26', name: 'Dadra and Nagar Haveli and Daman and Diu' },
  { code: 'DL', gstCode: '07', name: 'Delhi' },
  { code: 'GA', gstCode: '30', name: 'Goa' },
  { code: 'GJ', gstCode: '24', name: 'Gujarat' },
  { code: 'HR', gstCode: '06', name: 'Haryana' },
  { code: 'HP', gstCode: '02', name: 'Himachal Pradesh' },
  { code: 'JK', gstCode: '01', name: 'Jammu and Kashmir' },
  { code: 'JH', gstCode: '20', name: 'Jharkhand' },
  { code: 'KA', gstCode: '29', name: 'Karnataka' },
  { code: 'KL', gstCode: '32', name: 'Kerala' },
  { code: 'LA', gstCode: '38', name: 'Ladakh' },
  { code: 'LD', gstCode: '31', name: 'Lakshadweep' },
  { code: 'MP', gstCode: '23', name: 'Madhya Pradesh' },
  { code: 'MH', gstCode: '27', name: 'Maharashtra' },
  { code: 'MN', gstCode: '14', name: 'Manipur' },
  { code: 'ML', gstCode: '17', name: 'Meghalaya' },
  { code: 'MZ', gstCode: '15', name: 'Mizoram' },
  { code: 'NL', gstCode: '13', name: 'Nagaland' },
  { code: 'OD', gstCode: '21', name: 'Odisha' },
  { code: 'PY', gstCode: '34', name: 'Puducherry' },
  { code: 'PB', gstCode: '03', name: 'Punjab' },
  { code: 'RJ', gstCode: '08', name: 'Rajasthan' },
  { code: 'SK', gstCode: '11', name: 'Sikkim' },
  { code: 'TN', gstCode: '33', name: 'Tamil Nadu' },
  { code: 'TG', gstCode: '36', name: 'Telangana' },
  { code: 'TR', gstCode: '16', name: 'Tripura' },
  { code: 'UP', gstCode: '09', name: 'Uttar Pradesh' },
  { code: 'UK', gstCode: '05', name: 'Uttarakhand' },
  { code: 'WB', gstCode: '19', name: 'West Bengal' },
] as const;

export type StateCode = (typeof INDIAN_STATES)[number]['code'];
export const STATE_CODES = INDIAN_STATES.map((s) => s.code) as unknown as readonly [
  StateCode,
  ...StateCode[],
];

export function stateName(code: string): string {
  return INDIAN_STATES.find((s) => s.code === code)?.name ?? code;
}

export function stateByGstCode(gstCode: string) {
  return INDIAN_STATES.find((s) => s.gstCode === gstCode);
}

/**
 * Initial category tree (all 22 categories from the brief, nested sensibly).
 * GST rates are DEFAULTS ONLY (post Sept-2025 GST rationalisation, 5%/18% slabs) and are
 * flagged in docs/COMPLIANCE.md for verification by a chartered accountant. Sellers can set
 * the correct rate per product (e.g. apparel above ₹2,500 attracts a higher slab).
 */
export interface CategorySeed {
  name: string;
  slug: string;
  gstRateBps: number;
  hsnCode: string;
  children?: CategorySeed[];
}

export const DEFAULT_CATEGORY_TREE: CategorySeed[] = [
  { name: 'Mobiles', slug: 'mobiles', gstRateBps: 1800, hsnCode: '8517' },
  {
    name: 'Electronics',
    slug: 'electronics',
    gstRateBps: 1800,
    hsnCode: '8543',
    children: [
      { name: 'Laptops', slug: 'laptops', gstRateBps: 1800, hsnCode: '8471' },
      { name: 'Computers', slug: 'computers', gstRateBps: 1800, hsnCode: '8471' },
    ],
  },
  {
    name: 'Fashion',
    slug: 'fashion',
    gstRateBps: 500,
    hsnCode: '6109',
    children: [
      { name: "Men's Fashion", slug: 'mens-fashion', gstRateBps: 500, hsnCode: '6205' },
      { name: "Women's Fashion", slug: 'womens-fashion', gstRateBps: 500, hsnCode: '6204' },
      { name: 'Kids Fashion', slug: 'kids-fashion', gstRateBps: 500, hsnCode: '6111' },
      { name: 'Shoes', slug: 'shoes', gstRateBps: 500, hsnCode: '6404' },
      { name: 'Watches', slug: 'watches', gstRateBps: 1800, hsnCode: '9102' },
      { name: 'Bags', slug: 'bags', gstRateBps: 1800, hsnCode: '4202' },
      { name: 'Jewellery', slug: 'jewellery', gstRateBps: 300, hsnCode: '7113' },
      { name: 'Accessories', slug: 'accessories', gstRateBps: 1800, hsnCode: '4203' },
    ],
  },
  { name: 'Grocery', slug: 'grocery', gstRateBps: 500, hsnCode: '2106' },
  {
    name: 'Home and Kitchen',
    slug: 'home-and-kitchen',
    gstRateBps: 1800,
    hsnCode: '7323',
    children: [{ name: 'Furniture', slug: 'furniture', gstRateBps: 1800, hsnCode: '9403' }],
  },
  { name: 'Beauty', slug: 'beauty', gstRateBps: 1800, hsnCode: '3304' },
  {
    name: 'Sports',
    slug: 'sports',
    gstRateBps: 500,
    hsnCode: '9506',
    children: [{ name: 'Fitness', slug: 'fitness', gstRateBps: 500, hsnCode: '9506' }],
  },
  { name: 'Books', slug: 'books', gstRateBps: 0, hsnCode: '4901' },
  { name: 'Toys', slug: 'toys', gstRateBps: 500, hsnCode: '9503' },
  { name: 'Automotive', slug: 'automotive', gstRateBps: 1800, hsnCode: '8708' },
];

export const GST_RATE_OPTIONS_BPS = [0, 300, 500, 1800, 4000] as const;

export const LIMITS = {
  maxQtyPerLine: 10,
  maxCartLines: 50,
  maxImagesPerProduct: 10,
  maxUploadBytes: 5 * 1024 * 1024,
  pageSizeDefault: 24,
  pageSizeMax: 100,
  otpTtlSeconds: 300,
  otpMaxAttempts: 5,
  otpResendCooldownSeconds: 30,
  sessionTtlDays: 30,
  emailVerifyTtlHours: 24,
  passwordResetTtlMinutes: 30,
  paymentTimeoutMinutes: 30,
  defaultReturnWindowDays: 7,
} as const;

/** Defaults for runtime-configurable platform settings (stored in the Setting table). */
export const DEFAULT_SETTINGS = {
  'shipping.freeThresholdPaise': 49_900,
  'shipping.feePaise': 4_000,
  'shipping.provider': 'MANUAL',
  'payment.codEnabled': true,
  'payment.codFeePaise': 0,
  'payment.codMaxOrderPaise': 50_000_00,
  'payment.razorpayEnabled': true,
  /** GST TCS u/s 52 CGST Act — VERIFY current rate with a CA (configurable). */
  'tax.tcsRateBps': 50,
  /** Income-tax TDS u/s 194-O — VERIFY current rate with a CA (configurable). */
  'tax.tdsRateBps': 10,
  /** GST charged on marketplace commission (services). */
  'tax.commissionGstRateBps': 1800,
  'commission.defaultRateBps': 1000,
  'returns.defaultWindowDays': 7,
  'platform.grievanceOfficer': {
    name: 'Grievance Officer (configure in Admin → Settings)',
    email: 'grievance@rshub.in',
    phone: '',
    address: '',
  },
  'platform.legalEntity': {
    name: 'RSHUB (configure legal entity name)',
    gstin: '',
    cin: '',
    address: '',
  },
} as const;

export type SettingKey = keyof typeof DEFAULT_SETTINGS;
