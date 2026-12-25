import { BarChart3, Boxes, LayoutDashboard, LifeBuoy, Package, PackagePlus, Receipt, ShoppingBag, Store, TicketPercent, Undo2, Wallet, type LucideIcon } from 'lucide-react';

export interface SellerNavItem {
  href: string;
  label: string;
  Icon: LucideIcon;
  /** exact match only (dashboard / add product) */
  exact?: boolean;
  badge?: 'orders' | 'returns';
}

export const SELLER_NAV: { title: string; items: SellerNavItem[] }[] = [
  {
    title: 'Overview',
    items: [{ href: '/seller', label: 'Dashboard', Icon: LayoutDashboard, exact: true }],
  },
  {
    title: 'Sales',
    items: [
      { href: '/seller/orders', label: 'Orders', Icon: ShoppingBag, badge: 'orders' },
      { href: '/seller/returns', label: 'Returns', Icon: Undo2, badge: 'returns' },
    ],
  },
  {
    title: 'Catalogue',
    items: [
      { href: '/seller/products', label: 'Products', Icon: Package },
      { href: '/seller/products/new', label: 'Add product', Icon: PackagePlus, exact: true },
      { href: '/seller/inventory', label: 'Inventory', Icon: Boxes },
      { href: '/seller/coupons', label: 'Coupons', Icon: TicketPercent },
    ],
  },
  {
    title: 'Business',
    items: [
      { href: '/seller/analytics', label: 'Analytics', Icon: BarChart3 },
      { href: '/seller/commissions', label: 'Commissions', Icon: Receipt },
      { href: '/seller/payouts', label: 'Payouts', Icon: Wallet },
    ],
  },
  {
    title: 'Account',
    items: [
      { href: '/seller/profile', label: 'Store profile', Icon: Store },
      { href: '/seller/help', label: 'Help', Icon: LifeBuoy },
    ],
  },
];

export function isSellerNavActive(item: SellerNavItem, pathname: string): boolean {
  if (item.exact) return pathname === item.href;
  if (item.href === '/seller/products') return pathname.startsWith('/seller/products') && pathname !== '/seller/products/new';
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
