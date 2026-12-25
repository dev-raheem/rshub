/**
 * Navigation filtering for the admin sidebar (pure; the icon-bearing config lives in shell/nav-config).
 * The UI only hides what the user cannot use — the API enforces every permission regardless.
 */
export interface NavItemBase {
  href: string;
  label: string;
  /** required permission; undefined = visible to every admin */
  permission?: string;
}

export interface NavGroupBase<I extends NavItemBase = NavItemBase> {
  label: string;
  items: I[];
}

export function filterNav<I extends NavItemBase>(groups: readonly NavGroupBase<I>[], permissions: readonly string[]): NavGroupBase<I>[] {
  const held = new Set(permissions);
  return groups
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.permission || held.has(i.permission)) }))
    .filter((g) => g.items.length > 0);
}

/**
 * The nav item that best matches the current pathname: exact match or the longest href that is a
 * path-segment prefix. `/admin` only matches itself so it doesn't light up for every page.
 */
export function activeHref(pathname: string, hrefs: readonly string[], root = '/admin'): string | null {
  let best: string | null = null;
  for (const href of hrefs) {
    const match = href === root ? pathname === root : pathname === href || pathname.startsWith(`${href}/`);
    if (match && (!best || href.length > best.length)) best = href;
  }
  return best;
}
