'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, ChevronsLeft, ChevronsRight, ExternalLink, LogOut, Menu as MenuIcon, Search, ShieldAlert, Store, User } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { NotificationView, Paginated, SessionUser } from '@rshub/shared';
import { Logo, LogoMark } from '@/components/brand/logo';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/dialog';
import { Menu, MenuItem, MenuLabel, MenuLinkItem, MenuSeparator } from '@/components/ui/menu';
import { Skeleton } from '@/components/ui/skeleton';
import { useLogout, useSession } from '@/hooks/use-session';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { ak } from '../hooks/use-admin';
import { relativeTime, initials } from '../lib/format';
import { activeHref, filterNav } from '../lib/nav';
import { GlobalSearch } from './global-search';
import { ADMIN_NAV, type NavItem } from './nav-config';

const COLLAPSE_KEY = 'rshub.admin.sidebar';

function SidebarNav({ user, collapsed, onNavigate }: { user: SessionUser; collapsed: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const groups = useMemo(() => filterNav(ADMIN_NAV, user.permissions), [user.permissions]);
  const active = activeHref(pathname, groups.flatMap((g) => g.items.map((i) => i.href)));
  return (
    <nav aria-label="Admin" className="no-scrollbar flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {groups.map((g) => (
        <div key={g.label}>
          {!collapsed && <p className="mb-1.5 px-3 text-[0.68rem] font-bold tracking-wider text-white/50 uppercase">{g.label}</p>}
          <ul className="space-y-0.5">
            {g.items.map((item: NavItem) => {
              const on = item.href === active;
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={on ? 'page' : undefined}
                    title={collapsed ? item.label : undefined}
                    className={cn(
                      'flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                      collapsed && 'justify-center px-0',
                      on ? 'bg-white/12 text-white shadow-[inset_3px_0_0_0_var(--color-accent-500)]' : 'text-white/75 hover:bg-white/6 hover:text-white',
                    )}
                  >
                    <Icon className={cn('size-[1.1rem] shrink-0', on ? 'text-accent-400' : 'text-white/50')} aria-hidden />
                    {collapsed ? <span className="sr-only">{item.label}</span> : <span className="truncate">{item.label}</span>}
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

function NotificationsBell() {
  const qc = useQueryClient();
  const count = useQuery({ queryKey: ak('notif-count'), queryFn: () => api<{ count: number }>('/notifications/unread-count'), refetchInterval: 60_000 });
  const [open, setOpen] = useState(false);
  const list = useQuery({
    queryKey: ak('notif-list'),
    queryFn: () => api<Paginated<NotificationView>>('/notifications', { query: { pageSize: 8 } }),
    enabled: open,
  });
  const unread = count.data?.count ?? 0;
  const [now] = useState(() => Date.now());
  const markAll = async () => {
    await api('/notifications/read-all', { method: 'POST' }).catch(() => undefined);
    await qc.invalidateQueries({ queryKey: ak('notif-count') });
    await qc.invalidateQueries({ queryKey: ak('notif-list') });
  };
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Notifications"
      trigger={
        <button type="button" className="relative rounded-xl p-2.5 text-gray-600 hover:bg-gray-100 hover:text-navy-900" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
          <Bell className="size-5" />
          {unread > 0 && <span className="absolute top-1.5 right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-500 px-1 text-[0.6rem] font-bold text-white">{unread > 99 ? '99+' : unread}</span>}
        </button>
      }
      footer={
        unread > 0 ? (
          <Button variant="outline" fullWidth onClick={() => void markAll()}>
            Mark all as read
          </Button>
        ) : undefined
      }
    >
      {list.isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : list.isError ? (
        <p className="text-sm text-danger-500">Couldn’t load notifications.</p>
      ) : (list.data?.items ?? []).length === 0 ? (
        <div className="py-10 text-center">
          <Bell className="mx-auto size-8 text-gray-300" aria-hidden />
          <p className="mt-2 text-sm font-semibold text-navy-900">You’re all caught up</p>
          <p className="text-xs text-gray-500">Seller submissions, failed refunds and new tickets show up here.</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {list.data!.items.map((n) => {
            const url = typeof n.data?.url === 'string' && n.data.url.startsWith('/') ? n.data.url : null;
            const body = (
              <div className={cn('rounded-xl border p-3', n.readAt ? 'border-gray-100' : 'border-brand-100 bg-brand-50/50')}>
                <p className="text-sm font-semibold text-navy-900">{n.title}</p>
                <p className="mt-0.5 text-xs text-gray-600">{n.body}</p>
                <p className="mt-1 text-[0.7rem] text-gray-400">{relativeTime(n.createdAt, now)}</p>
              </div>
            );
            return (
              <li key={n.id}>
                {url ? (
                  <Link href={url} onClick={() => setOpen(false)} className="block">
                    {body}
                  </Link>
                ) : (
                  body
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}

function UserMenu({ user }: { user: SessionUser }) {
  const logout = useLogout();
  return (
    <Menu
      trigger={
        <button type="button" className="flex items-center gap-2 rounded-xl p-1 pr-2 hover:bg-gray-100" aria-label="Account menu">
          <span className="flex size-8 items-center justify-center rounded-full bg-navy-900 text-xs font-bold text-white">{initials(user.name)}</span>
          <span className="hidden max-w-32 truncate text-sm font-semibold text-navy-900 lg:block">{user.name}</span>
        </button>
      }
    >
      <MenuLabel>
        <span className="block text-sm font-semibold text-navy-900">{user.name}</span>
        <span className="block font-normal">{user.email ?? user.phone}</span>
        <span className="mt-1 block font-normal text-brand-700">{user.roles.filter((r) => r !== 'CUSTOMER').join(', ').replaceAll('_', ' ')}</span>
      </MenuLabel>
      <MenuSeparator />
      <MenuLinkItem>
        <Link href="/">
          <ExternalLink /> View storefront
        </Link>
      </MenuLinkItem>
      <MenuLinkItem>
        <Link href="/account">
          <User /> My account
        </Link>
      </MenuLinkItem>
      {user.seller && (
        <MenuLinkItem>
          <Link href="/seller">
            <Store /> Seller panel
          </Link>
        </MenuLinkItem>
      )}
      <MenuSeparator />
      <MenuItem onSelect={() => logout.mutate()} danger>
        <LogOut /> Sign out
      </MenuItem>
    </Menu>
  );
}

export function ShellSkeleton() {
  return (
    <div className="flex min-h-screen bg-gray-50" aria-busy="true" aria-label="Loading RSHUB Admin">
      <div className="hidden w-64 shrink-0 bg-navy-950 lg:block" />
      <div className="flex-1">
        <div className="h-16 border-b border-gray-200 bg-white" />
        <div className="space-y-4 p-6">
          <Skeleton className="h-8 w-64" />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-28 rounded-2xl" />
            ))}
          </div>
          <Skeleton className="h-80 rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

function Forbidden({ user }: { user: SessionUser }) {
  return (
    <main id="main" className="flex min-h-screen items-center justify-center bg-gray-50 p-6">
      <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-card">
        <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-danger-50 text-danger-500">
          <ShieldAlert className="size-7" aria-hidden />
        </div>
        <p className="mt-4 text-xs font-bold tracking-wider text-gray-400 uppercase">Error 403</p>
        <h1 className="mt-1 font-display text-2xl font-extrabold text-navy-900">No admin access</h1>
        <p className="mt-2 text-sm text-gray-500">
          You’re signed in as <strong className="text-navy-900">{user.email ?? user.name}</strong>, which doesn’t have an RSHUB Admin role. Ask a Super Admin to invite you from Staff &amp; roles.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Button asChild variant="secondary">
            <Link href="/">Go to storefront</Link>
          </Button>
          {user.seller && (
            <Button asChild variant="outline">
              <Link href="/seller">Seller panel</Link>
            </Button>
          )}
        </div>
      </div>
    </main>
  );
}

/** RSHUB Admin frame: access guard, collapsible sidebar (Sheet on mobile), top bar. */
export function AdminShell({ children }: { children: ReactNode }) {
  const { user, isLoading } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    // restore the desktop sidebar preference after mount (localStorage is client-only)
    const stored = window.localStorage.getItem(COLLAPSE_KEY) === '1';
    if (stored) {
      const id = window.setTimeout(() => setCollapsed(true), 0);
      return () => window.clearTimeout(id);
    }
  }, []);

  useEffect(() => {
    if (!isLoading && !user) router.replace(`/login?next=${encodeURIComponent(pathname || '/admin')}`);
  }, [isLoading, user, router, pathname]);

  if (isLoading || !user) return <ShellSkeleton />;
  if (!user.isAdmin) return <Forbidden user={user} />;

  const toggle = () => {
    setCollapsed((c) => {
      window.localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
      return !c;
    });
  };

  return (
    <div className="flex min-h-screen bg-gray-50/80">
      <aside className={cn('sticky top-0 hidden h-screen shrink-0 flex-col bg-navy-950 transition-[width] duration-200 lg:flex', collapsed ? 'w-[4.5rem]' : 'w-64')}>
        <div className={cn('flex h-16 items-center border-b border-white/10', collapsed ? 'justify-center' : 'px-5')}>
          <Link href="/admin" aria-label="RSHUB Admin home">
            {collapsed ? <LogoMark className="size-9" /> : <Logo theme="dark" surface="Admin" />}
          </Link>
        </div>
        <SidebarNav user={user} collapsed={collapsed} />
        <button
          type="button"
          onClick={toggle}
          className="flex items-center gap-2 border-t border-white/10 px-5 py-3 text-xs font-semibold text-white/50 hover:text-white"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
        >
          {collapsed ? <ChevronsRight className="mx-auto size-4" /> : <ChevronsLeft className="size-4" />}
          {!collapsed && 'Collapse'}
        </button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-gray-200/80 bg-white/90 px-3 backdrop-blur sm:px-5">
          <Sheet
            open={mobileOpen}
            onOpenChange={setMobileOpen}
            side="left"
            title={<Logo surface="Admin" />}
            trigger={
              <button type="button" className="rounded-xl p-2.5 text-navy-900 hover:bg-gray-100 lg:hidden" aria-label="Open navigation">
                <MenuIcon className="size-5" />
              </button>
            }
          >
            <div className="-mx-5 -my-4 flex min-h-full flex-col bg-navy-950">
              <SidebarNav user={user} collapsed={false} onNavigate={() => setMobileOpen(false)} />
            </div>
          </Sheet>
          <Link href="/admin" className="lg:hidden" aria-label="RSHUB Admin home">
            <LogoMark className="size-8" />
          </Link>
          <GlobalSearch user={user} trigger={(open) => (
            <button
              type="button"
              onClick={open}
              className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3 text-left text-sm text-gray-500 hover:border-gray-300 sm:max-w-md"
            >
              <Search className="size-4 shrink-0" aria-hidden />
              <span className="truncate">Search orders, products, customers…</span>
              <kbd className="ml-auto hidden rounded-md border border-gray-200 bg-white px-1.5 py-0.5 text-[0.65rem] font-semibold text-gray-400 sm:block">⌘K</kbd>
            </button>
          )} />
          <div className="ml-auto flex items-center gap-1">
            <NotificationsBell />
            <UserMenu user={user} />
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-[1400px] flex-1 px-3 py-5 sm:px-6 sm:py-7">
          {children}
        </main>
      </div>
    </div>
  );
}
