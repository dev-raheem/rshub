'use client';

import type { SessionUser } from '@rshub/shared';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { ErrorState } from '@/components/ui/empty-state';
import { PageSpinner } from '@/components/ui/spinner';
import { useSessionState } from '../session';
import { useHydrated } from '../use-hydrated';

/** Where a signed-out visitor should go to sign in and come back. */
export function loginHref(next: string): string {
  return `/login?next=${encodeURIComponent(next)}`;
}

/**
 * Client-side gate for customer pages. The API enforces auth on every call; this only avoids
 * flashing an empty account page and sends guests to /login?next=<this page>.
 */
export function RequireAuth({ children, fallback }: { children: (user: SessionUser) => ReactNode; fallback?: ReactNode }) {
  const hydrated = useHydrated();
  const { user, resolved, status, refetch } = useSessionState();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (hydrated && resolved && !user) {
      const search = typeof window !== 'undefined' ? window.location.search : '';
      router.replace(loginHref(`${pathname}${search}`));
    }
  }, [hydrated, resolved, user, router, pathname]);

  if (!hydrated || status === 'pending' || (resolved && !user)) return <>{fallback ?? <PageSpinner />}</>;
  if (status === 'error') {
    return <ErrorState title="We couldn’t check your sign-in" description="Please check your connection and try again." onRetry={() => void refetch()} />;
  }
  return <>{children(user!)}</>;
}
