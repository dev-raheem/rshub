/**
 * React-query keys for the account / checkout / support screens. They extend the shared prefixes in
 * `@/lib/query-keys` (e.g. everything under ['notifications'] is refreshed by invalidating that
 * prefix, which also refreshes the header's unread badge `qk.notificationsUnread`).
 */
export const ak = {
  authSessions: ['auth', 'sessions'] as const,
  notifications: (page: number) => ['notifications', 'list', page] as const,
  returns: (page: number) => ['returns', 'list', page] as const,
  returnDetail: (id: string) => ['returns', 'detail', id] as const,
  myReviews: (page: number) => ['reviews', 'mine', page] as const,
  tickets: (params: { page: number; status?: string }) => ['support', 'tickets', params] as const,
  ticket: (id: string) => ['support', 'ticket', id] as const,
  availableCoupons: ['coupons', 'available'] as const,
  checkoutQuote: (params: object) => ['checkout', 'quote', params] as const,
  orderOptions: ['orders', 'options'] as const,
};
