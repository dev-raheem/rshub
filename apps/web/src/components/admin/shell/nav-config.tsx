import {
  Boxes,
  Building2,
  ClipboardCheck,
  FileText,
  Home,
  Image as ImageIcon,
  LayoutDashboard,
  LifeBuoy,
  Mail,
  Megaphone,
  Package,
  Percent,
  Plug,
  ReceiptIndianRupee,
  RotateCcw,
  ScrollText,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Tags,
  TicketPercent,
  Undo2,
  UserCog,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { NavGroupBase, NavItemBase } from '../lib/nav';

export interface NavItem extends NavItemBase {
  icon: LucideIcon;
}

/** Sidebar groups; each item is shown only when the user holds `permission`. */
export const ADMIN_NAV: NavGroupBase<NavItem>[] = [
  {
    label: 'Overview',
    items: [
      { href: '/admin', label: 'Dashboard', icon: LayoutDashboard, permission: 'analytics.read' },
      { href: '/admin/ai', label: 'AI Assistant', icon: Sparkles, permission: 'ai.admin' },
    ],
  },
  {
    label: 'Catalog',
    items: [
      { href: '/admin/products', label: 'Products', icon: Package, permission: 'catalog.read' },
      { href: '/admin/moderation', label: 'Moderation queue', icon: ClipboardCheck, permission: 'catalog.moderate' },
      { href: '/admin/categories', label: 'Categories', icon: Tags, permission: 'catalog.manage' },
      { href: '/admin/brands', label: 'Brands', icon: Building2, permission: 'catalog.manage' },
      { href: '/admin/inventory', label: 'Inventory', icon: Boxes, permission: 'inventory.manage' },
    ],
  },
  {
    label: 'Sales',
    items: [
      { href: '/admin/orders', label: 'Orders', icon: ShoppingBag, permission: 'orders.read' },
      { href: '/admin/returns', label: 'Returns', icon: RotateCcw, permission: 'returns.manage' },
      { href: '/admin/refunds', label: 'Refunds', icon: Undo2, permission: 'refunds.manage' },
      { href: '/admin/invoices', label: 'Invoices', icon: FileText, permission: 'invoices.read' },
      { href: '/admin/coupons', label: 'Coupons', icon: TicketPercent, permission: 'coupons.manage' },
    ],
  },
  {
    label: 'People',
    items: [
      { href: '/admin/customers', label: 'Customers', icon: Users, permission: 'customers.read' },
      { href: '/admin/sellers', label: 'Sellers', icon: Store, permission: 'sellers.read' },
      { href: '/admin/staff', label: 'Staff & roles', icon: UserCog, permission: 'roles.manage' },
    ],
  },
  {
    label: 'Finance',
    items: [
      { href: '/admin/commissions', label: 'Commissions', icon: ReceiptIndianRupee, permission: 'commissions.manage' },
      { href: '/admin/commission-rules', label: 'Commission rules', icon: Percent, permission: 'commissions.manage' },
      { href: '/admin/payouts', label: 'Payouts', icon: Wallet, permission: 'payouts.read' },
    ],
  },
  {
    label: 'Content',
    items: [
      { href: '/admin/homepage', label: 'Homepage', icon: Home, permission: 'cms.manage' },
      { href: '/admin/banners', label: 'Banners', icon: ImageIcon, permission: 'cms.manage' },
      { href: '/admin/reviews', label: 'Reviews', icon: Star, permission: 'reviews.moderate' },
      { href: '/admin/newsletter', label: 'Newsletter', icon: Mail, permission: 'cms.manage' },
    ],
  },
  {
    label: 'Support',
    items: [
      { href: '/admin/tickets', label: 'Tickets', icon: LifeBuoy, permission: 'support.manage' },
      { href: '/admin/broadcast', label: 'Notifications broadcast', icon: Megaphone, permission: 'notifications.send' },
    ],
  },
  {
    label: 'System',
    items: [
      { href: '/admin/settings', label: 'Settings', icon: Settings, permission: 'settings.manage' },
      { href: '/admin/integrations', label: 'Integrations', icon: Plug, permission: 'settings.manage' },
      { href: '/admin/audit-logs', label: 'Audit logs', icon: ScrollText, permission: 'audit.read' },
      { href: '/admin/data-requests', label: 'Data requests', icon: ShieldCheck, permission: 'customers.manage' },
    ],
  },
];

