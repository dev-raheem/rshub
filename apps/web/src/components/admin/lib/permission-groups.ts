import { ALL_PERMISSIONS, type Permission } from '@rshub/shared';

/** Permission catalogue grouped by area for the role matrix editor (every permission appears once). */
export const PERMISSION_GROUPS: { label: string; permissions: Permission[] }[] = [
  { label: 'Insights', permissions: ['analytics.read', 'audit.read', 'ai.admin'] },
  { label: 'Catalog', permissions: ['catalog.read', 'catalog.manage', 'catalog.moderate', 'inventory.manage'] },
  { label: 'Orders & after-sales', permissions: ['orders.read', 'orders.manage', 'returns.manage', 'refunds.manage', 'invoices.read'] },
  { label: 'People', permissions: ['customers.read', 'customers.manage', 'sellers.read', 'sellers.manage', 'roles.manage'] },
  { label: 'Finance', permissions: ['commissions.manage', 'payouts.read', 'payouts.create', 'payouts.approve'] },
  { label: 'Marketing & content', permissions: ['coupons.manage', 'cms.manage', 'reviews.moderate', 'notifications.send'] },
  { label: 'Support & platform', permissions: ['support.manage', 'settings.manage'] },
];

/** Permissions missing from the groups (should be empty; guards against catalogue drift). */
export function ungroupedPermissions(all: readonly string[] = ALL_PERMISSIONS): string[] {
  const grouped = new Set(PERMISSION_GROUPS.flatMap((g) => g.permissions as string[]));
  return all.filter((p) => !grouped.has(p));
}

/** Toggle helpers for the matrix: returns a new sorted, de-duplicated list. */
export function togglePermission(list: readonly string[], permission: string, on: boolean): string[] {
  const set = new Set(list);
  if (on) set.add(permission);
  else set.delete(permission);
  return [...set].sort();
}

export function setGroup(list: readonly string[], group: readonly string[], on: boolean): string[] {
  const set = new Set(list);
  for (const p of group) {
    if (on) set.add(p);
    else set.delete(p);
  }
  return [...set].sort();
}

/** Permissions in `wanted` that the actor does not hold (the API rejects these with PRIVILEGE_ESCALATION). */
export function escalation(actorPermissions: readonly string[], wanted: readonly string[], existing: readonly string[] = []): string[] {
  const held = new Set(actorPermissions);
  const before = new Set(existing);
  return [...new Set(wanted)].filter((p) => !before.has(p) && !held.has(p));
}

/** UPPER_SNAKE_CASE key suggestion from a role name ("Content editor" → "CONTENT_EDITOR"). */
export function roleKeyFromName(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '_')
    .replace(/_+/g, '_')
    .toUpperCase()
    .replace(/^[^A-Z]+/, '')
    .slice(0, 40);
}
