'use client';

import type { SessionUser } from '@rshub/shared';
import { ChevronLeft, LogOut } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, type ReactNode } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { useLogout } from '@/hooks/use-session';
import { cn } from '@/lib/utils';
import { ACCOUNT_NAV, isNavActive } from './account-nav';
import { RequireAuth } from './kit/require-auth';
import { useSessionState } from './session';
import { useHydrated } from './use-hydrated';
import { UserAvatar } from './user-avatar';

const UserContext = createContext<SessionUser | null>(null);

/** The signed-in user inside an <AccountGate> (the gate guarantees it). */
export function useAccountUser(): SessionUser {
  const u = useContext(UserContext);
  if (!u) throw new Error('useAccountUser must be used inside <AccountGate>');
  return u;
}

/**
 * Per-page auth gate for account screens. The layout must always render {children} (instant
 * navigation validation), so gating lives in each page instead of the layout.
 */
export function AccountGate({ children }: { children: ReactNode }) {
  return (
    <RequireAuth fallback={<AccountContentSkeleton />}>
      {(user) => <UserContext.Provider value={user}>{children}</UserContext.Provider>}
    </RequireAuth>
  );
}

/** Account frame (side nav on desktop). Always renders its children. */
export function AccountShell({ children }: { children: ReactNode }) {
  return <ShellFrame>{children}</ShellFrame>;
}

function ShellFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const hydrated = useHydrated();
  const { user } = useSessionState();
  const logout = useLogout();
  const onOverview = pathname === '/account';

  return (
    <div className="container-page py-5 sm:py-8">
      <div className="grid gap-6 lg:grid-cols-[264px_minmax(0,1fr)] lg:gap-8">
        <aside className="hidden lg:block" aria-label="Account">
          <div className="sticky top-24 space-y-4">
            <div className="flex items-center gap-3 rounded-2xl border border-gray-200/80 bg-white p-4 shadow-card">
              {hydrated && user ? (
                <>
                  <UserAvatar user={user} size={44} />
                  <div className="min-w-0">
                    <p className="text-xs text-gray-500">Hello,</p>
                    <p className="truncate font-bold text-navy-900">{user.name}</p>
                  </div>
                </>
              ) : (
                <>
                  <Skeleton className="size-11 rounded-full" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3 w-12" />
                    <Skeleton className="h-4 w-28" />
                  </div>
                </>
              )}
            </div>
            <nav className="rounded-2xl border border-gray-200/80 bg-white p-2 shadow-card">
              {ACCOUNT_NAV.map((group) => (
                <div key={group.title} className="py-1">
                  <p className="px-3 pt-2 pb-1 text-[0.7rem] font-bold tracking-wider text-gray-400 uppercase">{group.title}</p>
                  <ul>
                    {group.items.map(({ href, label, Icon }) => {
                      const active = isNavActive(href, pathname);
                      return (
                        <li key={href}>
                          <Link
                            href={href}
                            aria-current={active ? 'page' : undefined}
                            className={cn(
                              'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                              active ? 'bg-brand-50 font-semibold text-brand-700' : 'text-navy-800 hover:bg-gray-50',
                            )}
                          >
                            <Icon className={cn('size-[18px]', active ? 'text-brand-600' : 'text-gray-400')} aria-hidden />
                            {label}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
              <div className="mt-1 border-t border-gray-100 pt-1">
                <button
                  type="button"
                  onClick={() => logout.mutate()}
                  disabled={logout.isPending}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-gray-600 hover:bg-danger-50 hover:text-danger-500 disabled:opacity-50"
                >
                  <LogOut className="size-[18px]" aria-hidden />
                  {logout.isPending ? 'Signing out…' : 'Sign out'}
                </button>
              </div>
            </nav>
          </div>
        </aside>

        <div className="min-w-0">
          {!onOverview && (
            <Link href="/account" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-gray-600 hover:text-brand-700 lg:hidden">
              <ChevronLeft className="size-4" aria-hidden /> My account
            </Link>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}

/** Mobile-only menu list shown on the overview page. */
export function AccountMenuList() {
  const logout = useLogout();
  return (
    <nav aria-label="Account menu" className="space-y-4 lg:hidden">
      {ACCOUNT_NAV.map((group) => (
        <section key={group.title}>
          <h2 className="mb-2 px-1 text-xs font-bold tracking-wider text-gray-500 uppercase">{group.title}</h2>
          <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200/80 bg-white shadow-card">
            {group.items
              .filter((i) => i.href !== '/account')
              .map(({ href, label, description, Icon }) => (
                <li key={href}>
                  <Link href={href} className="flex items-center gap-3 px-4 py-3.5 active:bg-gray-50">
                    <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-navy-900">{label}</span>
                      <span className="block truncate text-xs text-gray-500">{description}</span>
                    </span>
                    <ChevronLeft className="size-4 rotate-180 text-gray-400" aria-hidden />
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      ))}
      <button
        type="button"
        onClick={() => logout.mutate()}
        disabled={logout.isPending}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-white text-sm font-semibold text-danger-500 disabled:opacity-50"
      >
        <LogOut className="size-4" aria-hidden />
        {logout.isPending ? 'Signing out…' : 'Sign out'}
      </button>
    </nav>
  );
}

export function AccountContentSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-40 w-full rounded-2xl" />
      <Skeleton className="h-64 w-full rounded-2xl" />
    </div>
  );
}

export function AccountShellSkeleton() {
  return (
    <div className="container-page py-8" aria-busy="true" aria-label="Loading your account">
      <div className="grid gap-8 lg:grid-cols-[264px_minmax(0,1fr)]">
        <div className="hidden space-y-4 lg:block">
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-[480px] w-full rounded-2xl" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

