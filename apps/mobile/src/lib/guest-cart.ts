import { LIMITS } from '@rshub/shared';
import { useSyncExternalStore } from 'react';

import { getJSON, KEYS, remove, setJSON } from './storage';

export interface GuestItem {
  variantId: string;
  quantity: number;
}

interface GuestState {
  items: GuestItem[];
  couponCode: string | null;
  hydrated: boolean;
}

let state: GuestState = { items: [], couponCode: null, hydrated: false };
const listeners = new Set<() => void>();

function emit(next: GuestState) {
  state = next;
  listeners.forEach((l) => l());
}

function persist() {
  void setJSON(KEYS.guestCart, state.items);
  if (state.couponCode) void setJSON(KEYS.guestCoupon, state.couponCode);
  else void remove(KEYS.guestCoupon);
}

const maxQty = LIMITS.maxQtyPerLine;
const maxLines = LIMITS.maxCartLines;

/** Guest cart persisted in AsyncStorage; merged into the account cart at sign-in (POST /cart/merge). */
export const guestCart = {
  async hydrate() {
    if (state.hydrated) return;
    const [items, couponCode] = await Promise.all([
      getJSON<GuestItem[]>(KEYS.guestCart, []),
      getJSON<string | null>(KEYS.guestCoupon, null),
    ]);
    emit({ items: Array.isArray(items) ? items : [], couponCode, hydrated: true });
  },
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  add(variantId: string, quantity = 1) {
    const existing = state.items.find((i) => i.variantId === variantId);
    let items: GuestItem[];
    if (existing) {
      items = state.items.map((i) =>
        i.variantId === variantId ? { ...i, quantity: Math.min(maxQty, i.quantity + quantity) } : i,
      );
    } else {
      if (state.items.length >= maxLines) throw new Error('Your cart is full. Remove an item to add more.');
      items = [{ variantId, quantity: Math.min(maxQty, quantity) }, ...state.items];
    }
    emit({ ...state, items });
    persist();
  },
  setQty(variantId: string, quantity: number) {
    emit({ ...state, items: state.items.map((i) => (i.variantId === variantId ? { ...i, quantity: Math.max(1, Math.min(maxQty, quantity)) } : i)) });
    persist();
  },
  remove(variantId: string) {
    emit({ ...state, items: state.items.filter((i) => i.variantId !== variantId) });
    persist();
  },
  setCoupon(code: string | null) {
    emit({ ...state, couponCode: code });
    persist();
  },
  clear() {
    emit({ ...state, items: [], couponCode: null });
    persist();
  },
};

export function useGuestCart(): GuestState {
  return useSyncExternalStore(guestCart.subscribe, guestCart.get, guestCart.get);
}
