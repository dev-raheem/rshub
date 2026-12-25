/**
 * Maps URLs coming from the API (banner links, "view all" links, notification data.url — all
 * written as website paths) to routes in this app. App routes deliberately mirror the website's
 * paths (/p/:slug, /c/:slug, /search, /account/orders/:id, /support/tickets/:id ...).
 */
const KNOWN = [
  /^\/$/,
  /^\/p\/[^/]+$/,
  /^\/c\/[^/]+$/,
  /^\/search$/,
  /^\/cart$/,
  /^\/checkout$/,
  /^\/wishlist$/,
  /^\/categories$/,
  /^\/account$/,
  /^\/account\/orders(\/[^/]+)?$/,
  /^\/account\/(returns|addresses|notifications|privacy|profile)$/,
  /^\/support(\/tickets(\/new|\/[^/]+)?)?$/,
  /^\/orders\/[^/]+\/success$/,
  /^\/pay\/[^/]+$/,
  /^\/assistant$/,
];

export function toAppHref(url: string | null | undefined): string | null {
  if (!url) return null;
  let path = url.trim();
  // strip scheme/host for absolute URLs (https://rshub.in/..., rshub://...)
  path = path.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, '');
  if (!path.startsWith('/')) path = `/${path}`;
  const [pathname, search = ''] = path.split('?');
  let p = pathname.replace(/\/+$/, '') || '/';
  if (/^\/(product|products)\//.test(p)) p = p.replace(/^\/(product|products)\//, '/p/');
  if (/^\/(category|categories)\/[^/]+$/.test(p)) p = p.replace(/^\/(category|categories)\//, '/c/');
  if (/^\/brand\/[^/]+$/.test(p)) return `/search?brand=${encodeURIComponent(p.split('/')[2])}`;
  if (/^\/orders\/[^/]+$/.test(p)) p = `/account/orders/${p.split('/')[2]}`;
  if (!KNOWN.some((r) => r.test(p))) return null;
  return search ? `${p}?${search}` : p;
}
