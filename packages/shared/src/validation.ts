import { z } from 'zod';
import { STATE_CODES } from './constants.js';
import { RETURN_REASONS } from './order-status.js';
import { normalizeIndianPhone } from './text.js';

/**
 * Request schemas shared by the API (validation pipe) and clients (form validation).
 * The API is the authority: every schema here is re-validated server side.
 */

// ── primitives ───────────────────────────────────────────────────────────────
export const zId = z.string().min(1).max(64);
export const zEmail = z.email('Enter a valid email address').trim().toLowerCase().max(254);
export const zPhoneIN = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const n = normalizeIndianPhone(v);
    if (!n) {
      ctx.addIssue({ code: 'custom', message: 'Enter a valid 10-digit Indian mobile number' });
      return z.NEVER;
    }
    return n;
  });
export const zPassword = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');
export const zPincode = z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit PIN code');
export const zStateCode = z.enum(STATE_CODES);
export const zGstin = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Enter a valid 15-character GSTIN');
export const zPan = z.string().trim().toUpperCase().regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'Enter a valid PAN');
export const zIfsc = z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Enter a valid IFSC code');
export const zBankAccount = z.string().trim().regex(/^\d{9,18}$/, 'Enter a valid bank account number');
export const zOtp = z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code');
export const zPaise = z.number().int().min(0).max(2_000_000_000);
export const zName = z.string().trim().min(2, 'Name is too short').max(80);
export const zSlug = z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80);
export const zHsn = z.string().trim().regex(/^\d{4,8}$/, 'HSN must be 4–8 digits');
export const zGstRateBps = z.number().int().min(0).max(4000);
export const zUrl = z.url().max(2048);
export const zImageUrl = z.string().trim().min(1).max(2048);

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(24),
});

// ── auth ─────────────────────────────────────────────────────────────────────
export const registerSchema = z.object({
  name: zName,
  email: zEmail,
  phone: zPhoneIN.optional(),
  password: zPassword,
  marketingOptIn: z.boolean().optional().default(false),
});

export const loginSchema = z.object({
  /** email address or 10-digit mobile number */
  identifier: z.string().trim().min(3).max(254),
  password: z.string().min(1).max(128),
});

export const otpPurposeSchema = z.enum(['LOGIN', 'VERIFY_PHONE']);
export const otpRequestSchema = z.object({ phone: zPhoneIN, purpose: otpPurposeSchema });
export const otpVerifySchema = z.object({
  phone: zPhoneIN,
  code: zOtp,
  purpose: otpPurposeSchema,
  /** required when an OTP login creates a brand-new account */
  name: zName.optional(),
});
export const verifyEmailSchema = z.object({ token: z.string().min(20).max(200) });
export const forgotPasswordSchema = z.object({ email: zEmail });
export const resetPasswordSchema = z.object({ token: z.string().min(20).max(200), password: zPassword });
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: zPassword,
});

// ── account ──────────────────────────────────────────────────────────────────
export const updateProfileSchema = z.object({
  name: zName.optional(),
  avatarUrl: zImageUrl.nullable().optional(),
  marketingOptIn: z.boolean().optional(),
});

export const privacySettingsSchema = z.object({
  personalizationEnabled: z.boolean(),
});

export const addressTypeSchema = z.enum(['HOME', 'WORK', 'OTHER']);
export const addressSchema = z.object({
  name: zName,
  phone: zPhoneIN,
  line1: z.string().trim().min(3).max(200),
  line2: z.string().trim().max(200).optional().nullable(),
  landmark: z.string().trim().max(120).optional().nullable(),
  city: z.string().trim().min(2).max(80),
  state: zStateCode,
  pincode: zPincode,
  type: addressTypeSchema.default('HOME'),
  isDefault: z.boolean().optional().default(false),
});

// ── cart / checkout ──────────────────────────────────────────────────────────
export const cartAddSchema = z.object({
  variantId: zId,
  quantity: z.number().int().min(1).max(10).default(1),
});
export const cartUpdateSchema = z.object({ quantity: z.number().int().min(1).max(10) });
export const cartMergeSchema = z.object({
  items: z.array(z.object({ variantId: zId, quantity: z.number().int().min(1).max(10) })).max(50),
});
export const applyCouponSchema = z.object({ code: z.string().trim().toUpperCase().min(3).max(32) });

export const paymentMethodSchema = z.enum(['RAZORPAY', 'COD']);
export const checkoutQuoteSchema = z.object({
  addressId: zId.optional(),
  paymentMethod: paymentMethodSchema.optional(),
  couponCode: z.string().trim().toUpperCase().max(32).optional().nullable(),
});
export const placeOrderSchema = z.object({
  addressId: zId,
  paymentMethod: paymentMethodSchema,
  couponCode: z.string().trim().toUpperCase().max(32).optional().nullable(),
  /** The total the customer saw. If the server total differs the order is rejected (409 PRICE_CHANGED). */
  expectedTotalPaise: zPaise.optional(),
  notes: z.string().trim().max(500).optional(),
});
export const razorpayVerifySchema = z.object({
  razorpayOrderId: z.string().min(1).max(64),
  razorpayPaymentId: z.string().min(1).max(64),
  razorpaySignature: z.string().min(1).max(256),
});

// ── orders / returns ─────────────────────────────────────────────────────────
export const cancelOrderSchema = z.object({
  reason: z.string().trim().min(3).max(300),
  /** cancel only these items; omit to cancel every cancellable item */
  itemIds: z.array(zId).max(50).optional(),
});
export const returnRequestSchema = z.object({
  orderItemId: zId,
  reason: z.enum(RETURN_REASONS),
  comment: z.string().trim().max(1000).optional(),
  images: z.array(zImageUrl).max(5).optional().default([]),
  quantity: z.number().int().min(1).max(10).optional(),
});

// ── reviews ──────────────────────────────────────────────────────────────────
export const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().max(120).optional(),
  body: z.string().trim().max(4000).optional(),
  images: z.array(zImageUrl).max(5).optional().default([]),
});

// ── sellers ──────────────────────────────────────────────────────────────────
export const businessTypeSchema = z.enum([
  'INDIVIDUAL',
  'PROPRIETORSHIP',
  'PARTNERSHIP',
  'LLP',
  'PRIVATE_LIMITED',
  'PUBLIC_LIMITED',
]);
export const sellerRegisterSchema = z.object({
  storeName: z.string().trim().min(3).max(80),
  legalName: z.string().trim().min(3).max(120),
  businessType: businessTypeSchema,
  gstin: zGstin.optional().nullable(),
  pan: zPan,
  email: zEmail,
  phone: zPhoneIN,
  description: z.string().trim().max(2000).optional(),
  pickupAddress: z.object({
    line1: z.string().trim().min(3).max(200),
    line2: z.string().trim().max(200).optional().nullable(),
    city: z.string().trim().min(2).max(80),
    state: zStateCode,
    pincode: zPincode,
  }),
  bank: z.object({
    accountHolder: zName,
    accountNumber: zBankAccount,
    ifsc: zIfsc,
    bankName: z.string().trim().min(2).max(80),
  }),
});
export const sellerProfileUpdateSchema = z.object({
  storeName: z.string().trim().min(3).max(80).optional(),
  description: z.string().trim().max(2000).optional(),
  logoUrl: zImageUrl.nullable().optional(),
  bannerUrl: zImageUrl.nullable().optional(),
  supportEmail: zEmail.optional(),
  supportPhone: zPhoneIN.optional(),
  returnPolicy: z.string().trim().max(2000).optional(),
});
export const kycDocTypeSchema = z.enum(['PAN', 'GSTIN_CERT', 'CANCELLED_CHEQUE', 'ADDRESS_PROOF', 'OTHER']);

// ── catalog ──────────────────────────────────────────────────────────────────
export const specGroupSchema = z.object({
  group: z.string().trim().min(1).max(80),
  items: z
    .array(z.object({ label: z.string().trim().min(1).max(80), value: z.string().trim().min(1).max(500) }))
    .max(50),
});

export const variantInputSchema = z
  .object({
    id: zId.optional(),
    sku: z.string().trim().min(2).max(64).regex(/^[A-Za-z0-9._-]+$/, 'SKU may use letters, digits, . _ -'),
    title: z.string().trim().max(120).optional(),
    color: z.string().trim().max(40).optional().nullable(),
    colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().nullable(),
    size: z.string().trim().max(40).optional().nullable(),
    attributes: z.record(z.string().max(40), z.string().max(120)).optional().default({}),
    pricePaise: zPaise.refine((v) => v >= 100, 'Price must be at least ₹1'),
    mrpPaise: zPaise,
    stock: z.number().int().min(0).max(1_000_000),
    lowStockThreshold: z.number().int().min(0).max(10_000).optional(),
    weightGrams: z.number().int().min(1).max(100_000).optional(),
    isDefault: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => v.mrpPaise >= v.pricePaise, {
    message: 'MRP must be greater than or equal to the selling price',
    path: ['mrpPaise'],
  });

export const productUpsertSchema = z.object({
  title: z.string().trim().min(5).max(200),
  description: z.string().trim().min(20).max(20_000),
  categoryId: zId,
  brandId: zId.optional().nullable(),
  highlights: z.array(z.string().trim().min(1).max(200)).max(12).default([]),
  specifications: z.array(specGroupSchema).max(20).default([]),
  hsnCode: zHsn,
  gstRateBps: zGstRateBps,
  countryOfOrigin: z.string().trim().min(2).max(60).default('India'),
  manufacturerDetails: z.string().trim().max(500).optional().nullable(),
  warranty: z.string().trim().max(200).optional().nullable(),
  isCodAvailable: z.boolean().default(true),
  isReturnable: z.boolean().default(true),
  returnWindowDays: z.number().int().min(0).max(30).default(7),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  searchKeywords: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  metaTitle: z.string().trim().max(70).optional().nullable(),
  metaDescription: z.string().trim().max(170).optional().nullable(),
  images: z
    .array(z.object({ url: zImageUrl, alt: z.string().trim().max(200).optional(), variantSku: z.string().optional() }))
    .min(1, 'Add at least one image')
    .max(10),
  variants: z.array(variantInputSchema).min(1, 'Add at least one variant').max(100),
});

export const categoryUpsertSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: zSlug.optional(),
  parentId: zId.nullable().optional(),
  description: z.string().trim().max(1000).optional().nullable(),
  imageUrl: zImageUrl.optional().nullable(),
  gstRateBps: zGstRateBps.default(1800),
  hsnCode: zHsn.optional().nullable(),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
  isActive: z.boolean().default(true),
  metaTitle: z.string().trim().max(70).optional().nullable(),
  metaDescription: z.string().trim().max(170).optional().nullable(),
});

export const brandUpsertSchema = z.object({
  name: z.string().trim().min(1).max(80),
  slug: zSlug.optional(),
  logoUrl: zImageUrl.optional().nullable(),
  description: z.string().trim().max(1000).optional().nullable(),
  isFeatured: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

export const productSortSchema = z.enum(['relevance', 'popular', 'price_asc', 'price_desc', 'newest', 'rating', 'discount']);
export const productSearchSchema = paginationSchema.extend({
  q: z.string().trim().max(120).optional(),
  category: z.string().trim().max(80).optional(),
  brand: z.union([z.string(), z.array(z.string())]).optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  rating: z.coerce.number().min(0).max(5).optional(),
  discount: z.coerce.number().int().min(0).max(90).optional(),
  inStock: z.coerce.boolean().optional(),
  color: z.union([z.string(), z.array(z.string())]).optional(),
  size: z.union([z.string(), z.array(z.string())]).optional(),
  seller: z.string().trim().max(80).optional(),
  sort: productSortSchema.default('relevance'),
});

// ── coupons ──────────────────────────────────────────────────────────────────
export const couponUpsertSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,32}$/, 'Use 3–32 letters/digits'),
    description: z.string().trim().max(300).optional(),
    type: z.enum(['PERCENT', 'FLAT', 'FREE_SHIPPING']),
    value: z.number().int().min(0),
    maxDiscountPaise: zPaise.optional().nullable(),
    minOrderPaise: zPaise.default(0),
    startsAt: z.coerce.date().optional().nullable(),
    endsAt: z.coerce.date().optional().nullable(),
    usageLimit: z.number().int().min(1).optional().nullable(),
    usagePerUser: z.number().int().min(1).default(1),
    firstOrderOnly: z.boolean().default(false),
    categoryIds: z.array(zId).max(50).default([]),
    sellerId: zId.optional().nullable(),
    isActive: z.boolean().default(true),
  })
  .refine((c) => c.type !== 'PERCENT' || (c.value > 0 && c.value <= 9000), {
    message: 'Percent coupons take a value in basis points between 1 and 9000 (90%)',
    path: ['value'],
  })
  .refine((c) => !c.startsAt || !c.endsAt || c.endsAt > c.startsAt, {
    message: 'End date must be after start date',
    path: ['endsAt'],
  });

// ── support / misc ───────────────────────────────────────────────────────────
export const newsletterSchema = z.object({ email: zEmail });
export const supportTicketSchema = z.object({
  subject: z.string().trim().min(3).max(150),
  message: z.string().trim().min(5).max(4000),
  orderId: zId.optional(),
});
export const aiChatSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  conversationId: zId.optional(),
});
export const deviceTokenSchema = z.object({
  token: z.string().min(10).max(4096),
  platform: z.enum(['ANDROID', 'IOS', 'WEB']),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type OtpRequestInput = z.infer<typeof otpRequestSchema>;
export type OtpVerifyInput = z.infer<typeof otpVerifySchema>;
export type AddressInput = z.infer<typeof addressSchema>;
export type CartAddInput = z.infer<typeof cartAddSchema>;
export type PlaceOrderInput = z.infer<typeof placeOrderSchema>;
export type ReturnRequestInput = z.infer<typeof returnRequestSchema>;
export type ReviewInput = z.infer<typeof reviewSchema>;
export type SellerRegisterInput = z.infer<typeof sellerRegisterSchema>;
export type ProductUpsertInput = z.infer<typeof productUpsertSchema>;
export type VariantInput = z.infer<typeof variantInputSchema>;
export type CategoryUpsertInput = z.infer<typeof categoryUpsertSchema>;
export type BrandUpsertInput = z.infer<typeof brandUpsertSchema>;
export type CouponUpsertInput = z.infer<typeof couponUpsertSchema>;
export type ProductSearchInput = z.infer<typeof productSearchSchema>;
export type ProductSort = z.infer<typeof productSortSchema>;
