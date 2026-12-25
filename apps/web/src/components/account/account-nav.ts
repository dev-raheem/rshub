import { Bell, CircleHelp, Heart, House, LockKeyhole, MapPin, Package, RotateCcw, ShieldCheck, Star, UserRound, type LucideIcon } from 'lucide-react';

export interface AccountNavItem {
  href: string;
  label: string;
  description: string;
  Icon: LucideIcon;
}

export const ACCOUNT_NAV: { title: string; items: AccountNavItem[] }[] = [
  {
    title: 'Shopping',
    items: [
      { href: '/account', label: 'Overview', description: 'Your account at a glance', Icon: House },
      { href: '/account/orders', label: 'Orders', description: 'Track, cancel, return or buy again', Icon: Package },
      { href: '/account/returns', label: 'Returns & refunds', description: 'Return requests and refund status', Icon: RotateCcw },
      { href: '/wishlist', label: 'Wishlist', description: 'Products you’ve saved', Icon: Heart },
      { href: '/account/reviews', label: 'My reviews', description: 'Ratings and reviews you’ve written', Icon: Star },
    ],
  },
  {
    title: 'Account settings',
    items: [
      { href: '/account/profile', label: 'Profile', description: 'Name, photo, email and mobile', Icon: UserRound },
      { href: '/account/addresses', label: 'Addresses', description: 'Saved delivery addresses', Icon: MapPin },
      { href: '/account/notifications', label: 'Notifications', description: 'Order updates and alerts', Icon: Bell },
      { href: '/account/security', label: 'Login & security', description: 'Password and active sessions', Icon: LockKeyhole },
      { href: '/account/privacy', label: 'Privacy & data', description: 'Personalisation, data export, deletion', Icon: ShieldCheck },
    ],
  },
  {
    title: 'Help',
    items: [{ href: '/support', label: 'Help & support', description: 'FAQs, tickets and chat', Icon: CircleHelp }],
  },
];

/** Active nav entry for a pathname: exact for /account, prefix for the rest. */
export function isNavActive(href: string, pathname: string): boolean {
  if (href === '/account') return pathname === '/account';
  return pathname === href || pathname.startsWith(`${href}/`);
}
