'use client';

import type { SessionUser } from '@rshub/shared';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { ErrorState } from '@/components/ui/empty-state';
import { ApiError, errorMessage } from '@/lib/api';
import type { SellerAccount } from '../lib/types';
import { OnboardingStatus } from '../onboarding/onboarding-status';
import { SellerAccountContext } from './seller-context';
import { PanelSkeleton } from './panel-skeleton';
import { useHydrated, useSellerAccount, useSessionQuery } from './use-seller';

type GateMode =
  /** approved sellers only (unapproved see their onboarding status) */
  | 'approved'
  /** any seller account (store profile) */
  | 'any-seller'
  /** onboarding: signed-in users with or without a seller account */
  | 'onboarding';

/**
 * Client-side gate for seller pages. The API enforces access on every call; this only routes
 * people to the right screen: guests → /login, users without a seller account → onboarding,
 * unapproved sellers → their onboarding status.
 */
export function SellerGate({ mode = 'approved', children, fallback }: { mode?: GateMode; children: (ctx: { user: SessionUser; account: SellerAccount | null }) => ReactNode; fallback?: ReactNode }) {
  const hydrated = useHydrated();
  const router = useRouter();
  const pathname = usePathname();
  const session = useSessionQuery();
  const user = session.data ?? null;
  const hasSeller = !!user?.seller;
  const me = useSellerAccount(hydrated && hasSeller);
  const noSellerAccount = !hasSeller || (me.error instanceof ApiError && (me.error.status === 403 || me.error.status === 404));

  useEffect(() => {
    if (!hydrated || session.status !== 'success') return;
    if (!user) {
      const search = window.location.search;
      router.replace(`/login?next=${encodeURIComponent(`${pathname}${search}`)}`);
    } else if (noSellerAccount && mode !== 'onboarding') {
      router.replace('/seller/onboarding');
    }
  }, [hydrated, session.status, user, noSellerAccount, mode, router, pathname]);

  const skeleton = <>{fallback ?? <PanelSkeleton />}</>;
  if (!hydrated || session.isPending) return skeleton;
  if (session.isError) return <ErrorState title="We couldn’t check your sign-in" description={errorMessage(session.error)} onRetry={() => void session.refetch()} />;
  if (!user) return skeleton;

  if (noSellerAccount) {
    if (mode !== 'onboarding') return skeleton;
    return <>{children({ user, account: null })}</>;
  }
  if (me.isPending) return skeleton;
  if (me.isError) return <ErrorState title="We couldn’t load your seller account" description={errorMessage(me.error)} onRetry={() => void me.refetch()} />;

  const account = me.data;
  if (mode === 'approved' && account.status !== 'APPROVED') return <OnboardingStatus account={account} />;
  return <SellerAccountContext.Provider value={account}>{children({ user, account })}</SellerAccountContext.Provider>;
}
