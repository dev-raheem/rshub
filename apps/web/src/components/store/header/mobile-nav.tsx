'use client';

import type { CategoryNode } from '@rshub/shared';
import { Bell, ChevronDown, Heart, HelpCircle, LayoutDashboard, LayoutGrid, LogIn, LogOut, Menu as MenuIcon, Package, ShieldCheck, Store, Tag, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Sheet } from '@/components/ui/dialog';
import { useLogout, useSession } from '@/hooks/use-session';
import { cn } from '@/lib/utils';
import { firstName } from '../lib/format';
import { categoryHref, loginHref, ROUTES } from '../lib/routes';
import { LoginLink, useUnreadNotifications } from './header-actions';
import { PincodeChip } from './pincode-chip';

/** Mobile slide-in menu: account shortcuts + category accordion. */
export function MobileNav({ categories }: { categories: CategoryNode[] }) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const { user } = useSession();
  const logout = useLogout();
  const unread = useUnreadNotifications();

  const item = (href: string, icon: ReactNode, label: ReactNode) => (
    <li>
      <Link prefetch={false} href={href} className="flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium text-navy-800 hover:bg-gray-50 [&_svg]:size-5 [&_svg]:text-gray-500">
        {icon}
        {label}
      </Link>
    </li>
  );

  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      side="left"
      title={user ? `Hello, ${firstName(user.name)}` : 'Welcome to RSHUB'}
      trigger={
        <button type="button" aria-label="Open menu" className="flex size-11 items-center justify-center rounded-xl text-navy-900 hover:bg-gray-100 lg:hidden">
          <MenuIcon className="size-6" />
        </button>
      }
    >
      <div
        className="-mx-2 space-y-5"
        onClickCapture={(e) => {
          if ((e.target as HTMLElement).closest('a')) setOpen(false);
        }}
      >
        {!user && (
          <div className="flex gap-2 px-2">
            <LoginLink className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-brand-600 text-sm font-semibold text-white">
              <LogIn className="size-4" aria-hidden /> Login
            </LoginLink>
            <Link prefetch={false} href={ROUTES.register} className="flex h-11 flex-1 items-center justify-center rounded-xl border border-gray-300 text-sm font-semibold text-navy-900">
              Sign up
            </Link>
          </div>
        )}
        <div className="px-2">
          <PincodeChip tone="light" className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm" />
        </div>

        <section aria-labelledby="m-cats">
          <h2 id="m-cats" className="px-3 pb-1 text-xs font-semibold tracking-wider text-gray-400 uppercase">
            Shop by category
          </h2>
          <ul>
            {item(ROUTES.categories, <LayoutGrid />, 'All categories')}
            {categories.map((c) => (
              <li key={c.id}>
                {c.children.length ? (
                  <>
                    <button
                      type="button"
                      aria-expanded={expanded === c.id}
                      aria-controls={`m-cat-${c.id}`}
                      onClick={() => setExpanded((e) => (e === c.id ? null : c.id))}
                      className="flex h-11 w-full items-center justify-between rounded-xl px-3 text-left text-sm font-medium text-navy-800 hover:bg-gray-50"
                    >
                      {c.name}
                      <ChevronDown className={cn('size-4 text-gray-400 transition-transform', expanded === c.id && 'rotate-180')} aria-hidden />
                    </button>
                    {expanded === c.id && (
                      <ul id={`m-cat-${c.id}`} className="mb-1 ml-3 border-l border-gray-100 pl-2 animate-fade-in">
                        <li>
                          <Link prefetch={false} href={categoryHref(c.slug)} className="flex h-10 items-center rounded-lg px-3 text-sm font-semibold text-brand-700 hover:bg-brand-50">
                            All {c.name}
                          </Link>
                        </li>
                        {c.children.map((ch) => (
                          <li key={ch.id}>
                            <Link prefetch={false} href={categoryHref(ch.slug)} className="flex h-10 items-center rounded-lg px-3 text-sm text-gray-700 hover:bg-gray-50">
                              {ch.name}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                ) : (
                  <Link prefetch={false} href={categoryHref(c.slug)} className="flex h-11 items-center rounded-xl px-3 text-sm font-medium text-navy-800 hover:bg-gray-50">
                    {c.name}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="m-acc">
          <h2 id="m-acc" className="px-3 pb-1 text-xs font-semibold tracking-wider text-gray-400 uppercase">
            Your account
          </h2>
          <ul>
            {item(user ? ROUTES.account : loginHref(ROUTES.account), <UserRound />, 'My account')}
            {item(user ? ROUTES.orders : loginHref(ROUTES.orders), <Package />, 'Orders')}
            {item(user ? ROUTES.wishlist : loginHref(ROUTES.wishlist), <Heart />, 'Wishlist')}
            {user &&
              item(
                ROUTES.notifications,
                <Bell />,
                <span className="flex flex-1 items-center justify-between">
                  Notifications
                  {unread > 0 && <span className="rounded-full bg-accent-500 px-1.5 text-[0.65rem] font-bold text-white">{unread > 99 ? '99+' : unread}</span>}
                </span>,
              )}
            {user?.seller && item(ROUTES.sellerDashboard, <LayoutDashboard />, 'Seller dashboard')}
            {user?.isAdmin && item(ROUTES.admin, <ShieldCheck />, 'RSHUB Admin')}
            {item(ROUTES.brands, <Tag />, 'Brands')}
            {!user?.seller && item(ROUTES.sell, <Store />, 'Sell on RSHUB')}
            {item('/help', <HelpCircle />, 'Help centre')}
            {user && (
              <li>
                <button
                  type="button"
                  onClick={() => logout.mutate()}
                  className="flex h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-danger-500 hover:bg-danger-50"
                >
                  <LogOut className="size-5" aria-hidden /> Logout
                </button>
              </li>
            )}
          </ul>
        </section>
      </div>
    </Sheet>
  );
}
