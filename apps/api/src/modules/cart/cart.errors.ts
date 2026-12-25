/** Error codes specific to the cart module (in addition to the shared ErrorCode catalogue). */
export const CartErrorCode = {
  /** the cart already holds LIMITS.maxCartLines distinct items (422) */
  CART_LIMIT_REACHED: 'CART_LIMIT_REACHED',
  /** the cart line's product is no longer sold (inactive / hidden) (409) */
  ITEM_UNAVAILABLE: 'ITEM_UNAVAILABLE',
} as const;
