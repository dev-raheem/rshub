/**
 * Storefront routes owned by other workstreams (account, auth, cart/checkout, seller onboarding).
 * Kept in one place so integration can adjust a path without touching every component.
 */
export const ROUTES = {
  home: '/',
  search: '/search',
  categories: '/categories',
  brands: '/brands',
  login: '/login',
  register: '/register',
  account: '/account',
  orders: '/account/orders',
  wishlist: '/account/wishlist',
  notifications: '/account/notifications',
  cart: '/cart',
  checkout: '/checkout',
  sell: '/sell',
  sellerDashboard: '/seller',
  admin: '/admin',
} as const;

export const productHref = (slug: string, variantId?: string | null) => `/p/${encodeURIComponent(slug)}${variantId ? `?variant=${encodeURIComponent(variantId)}` : ''}`;
export const categoryHref = (slug: string) => `/c/${encodeURIComponent(slug)}`;
export const brandHref = (slug: string) => `/brand/${encodeURIComponent(slug)}`;
export const storeHref = (slug: string) => `/store/${encodeURIComponent(slug)}`;
export const searchHref = (q: string) => `/search?q=${encodeURIComponent(q.trim())}`;
export const loginHref = (next: string) => `${ROUTES.login}?next=${encodeURIComponent(next)}`;
