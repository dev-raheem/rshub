import type { SellerKey } from './types.js';

/** Demo coupons. Money values are paise; PERCENT values are basis points (1000 = 10%). */
export interface SeedCoupon {
  code: string;
  description: string;
  type: 'PERCENT' | 'FLAT' | 'FREE_SHIPPING';
  value: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  usagePerUser: number;
  usageLimit: number | null;
  firstOrderOnly: boolean;
  /** valid for this many days from the first seed run (null = no end date); renewed on re-run once lapsed */
  validForDays: number | null;
  seller: SellerKey | null;
}

export const DEMO_COUPONS: SeedCoupon[] = [
  {
    code: 'WELCOME10',
    description: '10% off your first order, up to ₹200.',
    type: 'PERCENT',
    value: 1000,
    maxDiscountPaise: 20_000,
    minOrderPaise: 0,
    usagePerUser: 1,
    usageLimit: null,
    firstOrderOnly: true,
    validForDays: null,
    seller: null,
  },
  {
    code: 'FLAT200',
    description: 'Flat ₹200 off on orders of ₹1,499 or more.',
    type: 'FLAT',
    value: 20_000,
    maxDiscountPaise: null,
    minOrderPaise: 149_900,
    usagePerUser: 2,
    usageLimit: null,
    firstOrderOnly: false,
    validForDays: null,
    seller: null,
  },
  {
    code: 'FREESHIP',
    description: 'Free delivery on orders of ₹299 or more.',
    type: 'FREE_SHIPPING',
    value: 0,
    maxDiscountPaise: null,
    minOrderPaise: 29_900,
    usagePerUser: 5,
    usageLimit: null,
    firstOrderOnly: false,
    validForDays: null,
    seller: null,
  },
  {
    code: 'FESTIVE15',
    description: 'Festive season special: 15% off, up to ₹500.',
    type: 'PERCENT',
    value: 1500,
    maxDiscountPaise: 50_000,
    minOrderPaise: 99_900,
    usagePerUser: 1,
    usageLimit: 5_000,
    firstOrderOnly: false,
    validForDays: 30,
    seller: null,
  },
  {
    code: 'THREADLINE10',
    description: 'Threadline Fashions: 10% off on our store, up to ₹300 (seller-funded).',
    type: 'PERCENT',
    value: 1000,
    maxDiscountPaise: 30_000,
    minOrderPaise: 99_900,
    usagePerUser: 2,
    usageLimit: 1_000,
    firstOrderOnly: false,
    validForDays: 60,
    seller: 'threadline',
  },
];

/** Commission rules (rate in basis points). The DEFAULT rule mirrors the commission.defaultRateBps setting. */
export const DEFAULT_COMMISSION_BPS = 1000;

export const CATEGORY_COMMISSIONS: { category: string; rateBps: number; note: string }[] = [
  { category: 'mobiles', rateBps: 500, note: 'Mobiles: thin margins, low commission' },
  { category: 'laptops', rateBps: 600, note: 'Laptops' },
  { category: 'electronics', rateBps: 700, note: 'Electronics (applies to the whole subtree unless overridden)' },
  { category: 'fashion', rateBps: 1500, note: 'Fashion and lifestyle (whole subtree unless overridden)' },
  { category: 'jewellery', rateBps: 800, note: 'Jewellery' },
  { category: 'books', rateBps: 1200, note: 'Books' },
];

export const SELLER_COMMISSIONS: { seller: SellerKey; rateBps: number; note: string }[] = [
  { seller: 'khelkitab', rateBps: 800, note: 'Founding-seller promotional rate (demo)' },
];
