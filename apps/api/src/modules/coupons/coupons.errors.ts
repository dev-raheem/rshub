/** Error codes specific to coupon management (in addition to the shared ErrorCode catalogue). */
export const CouponErrorCode = {
  /** another coupon already uses this code (409) */
  COUPON_CODE_TAKEN: 'COUPON_CODE_TAKEN',
  /** the code of a coupon that has been redeemed cannot change (409) */
  COUPON_CODE_LOCKED: 'COUPON_CODE_LOCKED',
} as const;
