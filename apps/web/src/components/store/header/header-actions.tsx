'use client';

import { useQuery } from '@tanstack/react-query';
import { Bell, ChevronDown, Heart, LayoutDashboard, LogOut, Package, ShieldCheck, ShoppingCart, Store, User, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { Menu, MenuLabel, MenuLinkItem, MenuItem, MenuSeparator } from '@/components/ui/menu';
import { useCartCount } from '@/hooks/use-cart';
import { useLogout, useSession } from '@/hooks/use-session';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { cn } from '@/lib/utils';
import { firstName } from '../lib/format';
import { loginHref, ROUTES } from '../lib/routes';

/** Unread in-app notifications for the signed-in user (GET /notifications/unread-count). */
export function useUnreadNotifications(): number {
  const { user } = useSession();
  const q = useQuery({
    queryKey: qk.notificationsUnread,
    enabled: !!user,
    queryFn: () => api<{ count: number }>('/notifications/unread-count').then((r) => r.count),
    staleTime: 60_000,
    refetchInterval: 120_000,
  });
  return user ? (q.data ?? 0) : 0;
}

/** Link to login that returns the shopper to the current page (read at click time, no URL hooks). */
export function LoginLink({ className, children }: { className?: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <Link
      href={ROUTES.login}
      className={className}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        router.push(loginHref(window.location.pathname + window.location.search));
      }}
    >
      {children}
    </Link>
  );
}

function CountBadge({ count, label }: { count: number; label: string }) {
  if (count <= 0) return null;
  return (
    <span className="absolute -top-1 -right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent-500 px-1 text-[0.65rem] font-bold text-white ring-2 ring-white">
      {count > 99 ? '99+' : count}
      <span className="sr-only"> {label}</span>
    </span>
  );
}

export function CartButton({ className }: { className?: string }) {
  const count = useCartCount();
  return (
    <Link
      href={ROUTES.cart}
      className={cn('relative flex h-11 items-center gap-2 rounded-xl px-2.5 text-navy-900 transition-colors hover:bg-gray-100', className)}
      aria-label={`Cart${count ? `, ${count} item${count === 1 ? '' : 's'}` : ''}`}
    >
      <span className="relative">
        <ShoppingCart className="size-6" aria-hidden />
        <CountBadge count={count} label="items in cart" />
      </span>
      <span className="hidden text-sm font-semibold xl:inline">Cart</span>
    </Link>
  );
}

export function WishlistButton() {
  return (
    <Link
      href={ROUTES.wishlist}
      className="hidden h-11 w-11 items-center justify-center rounded-xl text-navy-900 transition-colors hover:bg-gray-100 sm:flex"
      aria-label="Wishlist"
    >
      <Heart className="size-6" aria-hidden />
    </Link>
  );
}

export function AccountMenu() {
  const { user, isLoading } = useSession();
  const logout = useLogout();
  const unread = useUnreadNotifications();

  if (isLoading) return <div className="hidden h-11 w-28 rounded-xl skeleton sm:block" aria-hidden />;

  if (!user) {
    return (
      <Menu
        trigger={
          <button
            type="button"
            className="flex h-11 items-center gap-2 rounded-xl px-2.5 text-sm font-semibold text-navy-900 transition-colors hover:bg-gray-100"
          >
            <UserRound className="size-6" aria-hidden />
            <span className="hidden sm:inline">Login</span>
            <ChevronDown className="hidden size-4 text-gray-400 sm:block" aria-hidden />
          </button>
        }
      >
        <div className="px-3 py-2.5">
          <p className="text-sm font-bold text-navy-900">Welcome to RSHUB</p>
          <p className="mt-0.5 text-xs text-gray-500">Sign in to track orders, save your wishlist and check out faster.</p>
          <div className="mt-3 flex gap-2">
            <LoginLink className="flex h-9 flex-1 items-center justify-center rounded-lg bg-brand-600 text-sm font-semibold text-white hover:bg-brand-700">Login</LoginLink>
            <Link href={ROUTES.register} className="flex h-9 flex-1 items-center justify-center rounded-lg border border-gray-300 text-sm font-semibold text-navy-900 hover:border-brand-600">
              Sign up
            </Link>
          </div>
        </div>
        <MenuSeparator />
        <MenuLinkItem>
          <Link href={loginHref(ROUTES.orders)}>
            <Package /> Orders
          </Link>
        </MenuLinkItem>
        <MenuLinkItem>
          <Link href={loginHref(ROUTES.wishlist)}>
            <Heart /> Wishlist
          </Link>
        </MenuLinkItem>
        <MenuLinkItem>
          <Link href={ROUTES.sell}>
            <Store /> Sell on RSHUB
          </Link>
        </MenuLinkItem>
      </Menu>
    );
  }

  return (
    <Menu
      trigger={
        <button
          type="button"
          className="flex h-11 items-center gap-2 rounded-xl px-2.5 text-sm font-semibold text-navy-900 transition-colors hover:bg-gray-100"
          aria-label={`Account menu for ${user.name}${unread ? `, ${unread} unread notifications` : ''}`}
        >
          <span className="relative">
            <User className="size-6" aria-hidden />
            <CountBadge count={unread} label="unread notifications" />
          </span>
          <span className="hidden max-w-28 truncate sm:inline">{firstName(user.name)}</span>
          <ChevronDown className="hidden size-4 text-gray-400 sm:block" aria-hidden />
        </button>
      }
    >
      <MenuLabel>
        <span className="block text-sm font-bold text-navy-900">{user.name}</span>
        <span className="block truncate text-xs font-normal text-gray-500">{user.email ?? user.phone}</span>
      </MenuLabel>
      <MenuSeparator />
      <MenuLinkItem>
        <Link href={ROUTES.account}>
          <UserRound /> My account
        </Link>
      </MenuLinkItem>
      <MenuLinkItem>
        <Link href={ROUTES.orders}>
          <Package /> Orders
        </Link>
      </MenuLinkItem>
      <MenuLinkItem>
        <Link href={ROUTES.wishlist}>
          <Heart /> Wishlist
        </Link>
      </MenuLinkItem>
      <MenuLinkItem>
        <Link href={ROUTES.notifications} className="justify-between">
          <span className="flex items-center gap-2.5">
            <Bell /> Notifications
          </span>
          {unread > 0 && <span className="rounded-full bg-accent-500 px-1.5 text-[0.65rem] font-bold text-white">{unread > 99 ? '99+' : unread}</span>}
        </Link>
      </MenuLinkItem>
      {(user.seller || user.isAdmin) && <MenuSeparator />}
      {user.seller && (
        <MenuLinkItem>
          <Link href={ROUTES.sellerDashboard}>
            <LayoutDashboard /> Seller dashboard
          </Link>
        </MenuLinkItem>
      )}
      {user.isAdmin && (
        <MenuLinkItem>
          <Link href={ROUTES.admin}>
            <ShieldCheck /> RSHUB Admin
          </Link>
        </MenuLinkItem>
      )}
      <MenuSeparator />
      <MenuItem danger onSelect={() => logout.mutate()}>
        <LogOut /> {logout.isPending ? 'Signing out…' : 'Logout'}
      </MenuItem>
    </Menu>
  );
}
