'use client';

import { useNow } from '../account/use-now';

/** Seconds remaining until `deadlineMs` (null = none), ticking once a second. */
export function useSecondsUntil(deadlineMs: number | null): number {
  const now = useNow();
  if (deadlineMs === null || now === null) return 0;
  return Math.max(0, Math.ceil((deadlineMs - now) / 1000));
}
