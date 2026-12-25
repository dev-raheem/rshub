'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { safeNext } from '@/lib/utils';
import { useSessionState } from '../account/session';
import { useHydrated } from '../account/use-hydrated';

/** The validated post-auth destination from ?next= (never an external URL). */
export function useNextDestination(fallback = '/'): string {
  const params = useSearchParams();
  return safeNext(params.get('next'), fallback);
}

/** Sends already signed-in visitors away from login/register pages. Returns true while that happens. */
export function useRedirectIfSignedIn(destination: string): boolean {
  const hydrated = useHydrated();
  const { user, resolved } = useSessionState();
  const router = useRouter();
  const signedIn = hydrated && resolved && !!user;
  useEffect(() => {
    if (signedIn) router.replace(destination);
  }, [signedIn, destination, router]);
  return signedIn;
}

/** Carry ?next= across the auth pages (login ⇄ register ⇄ forgot password). */
export function withNext(path: string, next: string): string {
  return next && next !== '/' ? `${path}?next=${encodeURIComponent(next)}` : path;
}
