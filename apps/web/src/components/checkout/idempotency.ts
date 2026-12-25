/**
 * One Idempotency-Key per checkout attempt. It survives reloads and double clicks (sessionStorage)
 * so a retried POST /orders returns the same order instead of creating a second one, and it is
 * cleared once an order has been created.
 */
export const IDEMPOTENCY_STORAGE_KEY = 'rshub_checkout_idempotency_key';
const VALID_KEY = /^[A-Za-z0-9_-]{8,100}$/;

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function randomIdempotencyKey(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  // Non-secure contexts (plain-http LAN testing) have getRandomValues but not randomUUID.
  const bytes = new Uint8Array(16);
  c.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function getOrCreateIdempotencyKey(store: KeyValueStore | null, generate: () => string = randomIdempotencyKey): string {
  try {
    const existing = store?.getItem(IDEMPOTENCY_STORAGE_KEY);
    if (existing && VALID_KEY.test(existing)) return existing;
  } catch {
    /* storage blocked (private mode): fall through to an in-memory key */
  }
  const key = generate();
  try {
    store?.setItem(IDEMPOTENCY_STORAGE_KEY, key);
  } catch {
    /* ignore */
  }
  return key;
}

export function clearIdempotencyKey(store: KeyValueStore | null): void {
  try {
    store?.removeItem(IDEMPOTENCY_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/** sessionStorage when available (browser only). */
export function sessionStore(): KeyValueStore | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

/** Delivery estimate shown at checkout, remembered for the confirmation page of that order. */
const ETA_PREFIX = 'rshub_order_eta_';
export function rememberDeliveryEstimate(orderId: string, estimate: string | null | undefined): void {
  if (!estimate) return;
  try {
    sessionStore()?.setItem(`${ETA_PREFIX}${orderId}`, estimate);
  } catch {
    /* ignore */
  }
}
export function recallDeliveryEstimate(orderId: string): string | null {
  try {
    return sessionStore()?.getItem(`${ETA_PREFIX}${orderId}`) ?? null;
  } catch {
    return null;
  }
}
