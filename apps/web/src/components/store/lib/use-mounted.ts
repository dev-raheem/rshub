'use client';

import { useSyncExternalStore } from 'react';

const noop = () => () => {};

/** false during SSR and hydration, true afterwards (gate browser-only state without mismatches). */
export function useMounted(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}
