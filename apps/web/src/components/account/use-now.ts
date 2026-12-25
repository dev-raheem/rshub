'use client';

import { useSyncExternalStore } from 'react';

/** One shared 1-second clock for countdowns (resend OTP, payment expiry). */
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
let current = 0;

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (!timer) {
    current = Date.now();
    timer = setInterval(() => {
      current = Date.now();
      listeners.forEach((l) => l());
    }, 1000);
  }
  return () => {
    listeners.delete(cb);
    if (!listeners.size && timer) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

function snapshot(): number {
  if (!current) current = Date.now();
  return current;
}

/** Current time in ms, ticking every second on the client; null during server render/hydration. */
export function useNow(): number | null {
  return useSyncExternalStore(subscribe, snapshot, () => null);
}

/** ms timestamp `seconds` from now (kept out of render bodies for the purity lint). */
export function deadlineIn(seconds: number): number {
  return Date.now() + Math.max(0, seconds) * 1000;
}
