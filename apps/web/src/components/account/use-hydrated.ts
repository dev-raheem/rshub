'use client';

import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};

/**
 * false during the server render and the hydration pass, true afterwards. Gate UI that depends on
 * browser-only state (session cookie query, sessionStorage) on it so hydration always matches.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
