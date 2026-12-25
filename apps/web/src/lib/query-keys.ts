/** Central react-query keys so invalidations stay consistent across storefront, account, admin, seller. */
export const qk = {
  session: ['session'] as const,
  cart: ['cart'] as const,
  cartCount: ['cart', 'count'] as const,
  guestCart: (key: string) => ['cart', 'guest', key] as const,
  wishlistIds: ['wishlist', 'ids'] as const,
  wishlist: (page: number) => ['wishlist', page] as const,
  notificationsUnread: ['notifications', 'unread'] as const,
  orders: (params: object) => ['orders', params] as const,
  order: (id: string) => ['orders', id] as const,
  addresses: ['addresses'] as const,
};
