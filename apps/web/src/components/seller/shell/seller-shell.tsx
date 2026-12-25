'use client';

import type { Paginated } from '@rshub/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ExternalLink, HelpCircle, LogOut, Menu as MenuIcon, ShoppingCart, Store } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Logo } from '@/components/brand/logo';
import { Sheet } from '@/components/ui/dialog';
import { Menu, MenuItem, MenuLabel, MenuLinkItem, MenuSeparator } from '@/components/ui/menu';
import { Skeleton } from '@/components/ui/skeleton';
import { useLogout } from '@/hooks/use-session';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { StatusBadge } from '../kit/status-badge';
import { sk } from '../lib/keys';
import { SELLER_STATUS_LABELS } from '../lib/labels';
import type { SellerOrderCounts, SellerReturn } from '../lib/types';
import { SELLER_NAV, isSellerNavActive } from './nav';
import { useHydrated, useSellerAccount, useSessionQuery } from './use-seller';

/** Seller panel frame: sidebar + top bar. Always renders its children (gating lives in pages). */
export function SellerShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const onboarding = pathname.startsWith('/seller/onboarding');
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-1 flex-col bg-gray-50/80">
      <TopBar onMenu={() => setMenuOpen(true)} showMenuButton={!onboarding} />
      <div className="mx-auto flex w-full max-w-[1480px] flex-1">
        {!onboarding && (
          <aside className="sticky top-16 hidden h-[calc(100vh-4rem)] w-64 shrink-0 overflow-y-auto border-r border-gray-200/80 bg-white lg:block" aria-label="Seller navigation">
            <SellerNav />
          </aside>
        )}
        <main id="main" className={cn('min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8', onboarding && 'mx-auto max-w-5xl')}>
          {children}
        </main>
      </div>
      {!onboarding && (
        <Sheet open={menuOpen} onOpenChange={setMenuOpen} title={<Logo surface="Seller" />} side="left">
          <div className="-mx-3" onClick={(e) => (e.target as HTMLElement).closest('a') && setMenuOpen(false)}>
            <SellerNav />
          </div>
        </Sheet>
      )}
    </div>
  );
}

function TopBar({ onMenu, showMenuButton }: { onMenu: () => void; showMenuButton: boolean }) {
  const hydrated = useHydrated();
  const session = useSessionQuery();
  const user = session.data ?? null;
  const me = useSellerAccount(hydrated && !!user?.seller);
  const account = me.data;
  const logout = useLogout();
  const qc = useQueryClient();

  return (
    <header className="sticky top-0 z-40 h-16 border-b border-gray-200/80 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
      <div className="mx-auto flex h-full max-w-[1480px] items-center gap-3 px-4 sm:px-6">
        {showMenuButton && (
          <button type="button" onClick={onMenu} className="-ml-1 rounded-xl p-2 text-navy-800 hover:bg-gray-100 lg:hidden" aria-label="Open seller menu">
            <MenuIcon className="size-5" />
          </button>
        )}
        <Link href="/seller" className="shrink-0 rounded-lg focus-visible:ring-4 focus-visible:ring-brand-100 focus-visible:outline-none" aria-label="RSHUB Seller home">
          <Logo surface="Seller" className="[&_svg]:size-8" />
        </Link>
        {account && (
          <div className="ml-2 hidden min-w-0 items-center gap-2 border-l border-gray-200 pl-4 md:flex">
            <span className="truncate text-sm font-semibold text-navy-900">{account.storeName}</span>
            {account.status !== 'APPROVED' && <StatusBadge status={account.status} label={SELLER_STATUS_LABELS[account.status]} />}
          </div>
        )}
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          {account?.status === 'APPROVED' && (
            <Link href={`/store/${account.slug}`} target="_blank" className="hidden items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50 sm:inline-flex">
              <ExternalLink className="size-4" aria-hidden /> View store
            </Link>
          )}
          <Link href="/" className="hidden items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-navy-800 hover:bg-gray-100 md:inline-flex">
            <ShoppingCart className="size-4" aria-hidden /> Shop on RSHUB
          </Link>
          {!hydrated || session.isPending ? (
            <Skeleton className="h-9 w-24 rounded-xl" />
          ) : user ? (
            <Menu
              trigger={
                <button type="button" className="flex items-center gap-2 rounded-xl py-1.5 pr-2 pl-1.5 text-sm font-semibold text-navy-900 hover:bg-gray-100" aria-label="Account menu">
                  <span className="flex size-8 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-xs font-bold text-white" aria-hidden>
                    {user.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="hidden max-w-32 truncate sm:inline">{user.name}</span>
                  <ChevronDown className="size-4 text-gray-400" aria-hidden />
                </button>
              }
            >
              <MenuLabel>{user.email ?? user.phone ?? user.name}</MenuLabel>
              <MenuSeparator />
              {account?.status === 'APPROVED' && (
                <MenuLinkItem>
                  <Link href={`/store/${account.slug}`} target="_blank">
                    <Store /> View my store
                  </Link>
                </MenuLinkItem>
              )}
              <MenuLinkItem>
                <Link href="/seller/help">
                  <HelpCircle /> Seller help
                </Link>
              </MenuLinkItem>
              <MenuLinkItem>
                <Link href="/">
                  <ShoppingCart /> Go to storefront
                </Link>
              </MenuLinkItem>
              <MenuSeparator />
              <MenuItem
                danger
                onSelect={() => {
                  qc.removeQueries({ queryKey: sk.all });
                  logout.mutate();
                }}
              >
                <LogOut /> Sign out
              </MenuItem>
            </Menu>
          ) : (
            <Link href="/login?next=/seller" className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

function SellerNav() {
  const pathname = usePathname();
  const hydrated = useHydrated();
  const session = useSessionQuery();
  const me = useSellerAccount(hydrated && !!session.data?.seller);
  const approved = me.data?.status === 'APPROVED';

  const counts = useQuery({
    queryKey: sk.orderCounts,
    queryFn: () => api<SellerOrderCounts>('/seller/orders/counts'),
    enabled: approved,
    staleTime: 60_000,
  });
  const openReturns = useQuery({
    queryKey: sk.returnList({ status: 'REQUESTED', pageSize: 1 }),
    queryFn: () => api<Paginated<SellerReturn>>('/seller/returns', { query: { status: 'REQUESTED', pageSize: 1 } }),
    enabled: approved,
    staleTime: 60_000,
  });
  const badge = (b?: 'orders' | 'returns') => {
    if (b === 'orders') return counts.data?.counts.CONFIRMED ?? 0;
    if (b === 'returns') return openReturns.data?.total ?? 0;
    return 0;
  };

  return (
    <nav className="space-y-5 px-3 py-5">
      {SELLER_NAV.map((group) => (
        <div key={group.title}>
          <p className="px-3 pb-1.5 text-[0.68rem] font-bold tracking-wider text-gray-400 uppercase">{group.title}</p>
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = isSellerNavActive(item, pathname);
              const n = badge(item.badge);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                      active ? 'bg-brand-50 font-semibold text-brand-700' : 'text-navy-800 hover:bg-gray-50',
                    )}
                  >
                    <item.Icon className={cn('size-[18px] shrink-0', active ? 'text-brand-600' : 'text-gray-400 group-hover:text-gray-500')} aria-hidden />
                    <span className="flex-1">{item.label}</span>
                    {n > 0 && (
                      <span className="rounded-full bg-accent-500 px-1.5 py-0.5 text-[0.65rem] leading-none font-bold text-white tabular-nums" aria-label={`${n} need action`}>
                        {n > 99 ? '99+' : n}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
