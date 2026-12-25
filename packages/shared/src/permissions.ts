/**
 * RBAC permission catalogue. The API seeds these into the Permission table and enforces them with
 * @RequirePermissions(); the web admin uses them only to hide UI (never as a security boundary).
 */
export const PERMISSIONS = {
  'analytics.read': 'View dashboards and reports',
  'catalog.read': 'View all products, categories and brands',
  'catalog.manage': 'Create/edit products, categories and brands',
  'catalog.moderate': 'Approve or reject seller product listings',
  'inventory.manage': 'Adjust stock levels',
  'orders.read': 'View all orders',
  'orders.manage': 'Update order and shipment status, cancel orders',
  'returns.manage': 'Approve/reject returns',
  'refunds.manage': 'Initiate refunds',
  'customers.read': 'View customer accounts',
  'customers.manage': 'Suspend/reactivate customer accounts',
  'sellers.read': 'View sellers and KYC',
  'sellers.manage': 'Approve, reject and suspend sellers; verify KYC',
  'commissions.manage': 'Configure commission rules',
  'payouts.read': 'View seller payouts',
  'payouts.create': 'Create payout batches',
  'payouts.approve': 'Approve payout batches and mark them paid',
  'coupons.manage': 'Create and edit coupons',
  'cms.manage': 'Manage banners and homepage sections',
  'reviews.moderate': 'Moderate product reviews',
  'invoices.read': 'View and download GST invoices',
  'settings.manage': 'Change payment, shipping, tax and platform settings',
  'notifications.send': 'Send notifications/broadcasts',
  'roles.manage': 'Manage admin users, roles and permissions',
  'audit.read': 'View audit logs',
  'support.manage': 'Handle support tickets',
  'ai.admin': 'Use the AI admin assistant',
} as const;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export type SystemRole =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'CATALOG_MANAGER'
  | 'SUPPORT'
  | 'FINANCE'
  | 'SELLER'
  | 'CUSTOMER';

export const SYSTEM_ROLES: Record<SystemRole, { name: string; description: string; permissions: Permission[] }> = {
  SUPER_ADMIN: {
    name: 'Super Admin',
    description: 'Complete authorised control of the platform',
    permissions: ALL_PERMISSIONS,
  },
  ADMIN: {
    name: 'Admin',
    description: 'Day-to-day platform administration (cannot manage roles)',
    permissions: ALL_PERMISSIONS.filter((p) => p !== 'roles.manage'),
  },
  CATALOG_MANAGER: {
    name: 'Catalog Manager',
    description: 'Catalog, inventory, content and review moderation',
    permissions: [
      'analytics.read',
      'catalog.read',
      'catalog.manage',
      'catalog.moderate',
      'inventory.manage',
      'cms.manage',
      'reviews.moderate',
      'coupons.manage',
    ],
  },
  SUPPORT: {
    name: 'Customer Support',
    description: 'Orders, returns and customer care',
    permissions: [
      'orders.read',
      'orders.manage',
      'returns.manage',
      'customers.read',
      'support.manage',
      'catalog.read',
      'sellers.read',
    ],
  },
  FINANCE: {
    name: 'Finance',
    description: 'Payouts, commissions, refunds and invoices',
    permissions: [
      'analytics.read',
      'orders.read',
      'refunds.manage',
      'commissions.manage',
      'payouts.read',
      'payouts.create',
      'payouts.approve',
      'invoices.read',
      'sellers.read',
    ],
  },
  SELLER: {
    name: 'Seller',
    description: 'Marketplace seller (access is scoped to their own store by ownership checks)',
    permissions: [],
  },
  CUSTOMER: {
    name: 'Customer',
    description: 'Shopper',
    permissions: [],
  },
};

export const ADMIN_ROLES: SystemRole[] = ['SUPER_ADMIN', 'ADMIN', 'CATALOG_MANAGER', 'SUPPORT', 'FINANCE'];
