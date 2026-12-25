'use client';

import type { CartView } from '@rshub/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { useSession } from './use-session';

/**
 * Cart for both guests and signed-in users.
 *  - Guests: lines live in localStorage ('rshub_guest_cart'); priced live via POST /cart/preview.
 *  - Signed-in: server cart (GET /cart). The guest cart is merged into the account on login.
 */
const GUEST_KEY = 'rshub_guest_cart';
const GUEST_EVENT = 'rshub:guest-cart';

export interface GuestLine {
  variantId: string;
  quantity: number;
}

export function readGuestCart(): GuestLine[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = JSON.parse(localStorage.getItem(GUEST_KEY) ?? '[]') as GuestLine[];
    return Array.isArray(raw) ? raw.filter((l) => l && typeof l.variantId === 'string' && l.quantity > 0).slice(0, 50) : [];
  } catch {
    return [];
  }
}

function writeGuestCart(lines: GuestLine[]): void {
  localStorage.setItem(GUEST_KEY, JSON.stringify(lines));
  window.dispatchEvent(new Event(GUEST_EVENT));
}

export async function mergeGuestCartIntoAccount(): Promise<void> {
  const lines = readGuestCart();
  if (lines.length === 0) return;
  await api('/cart/merge', { method: 'POST', body: { items: lines } });
  localStorage.removeItem(GUEST_KEY);
  window.dispatchEvent(new Event(GUEST_EVENT));
}

function useGuestLines(): GuestLine[] {
  const [lines, setLines] = useState<GuestLine[]>([]);
  useEffect(() => {
    const sync = () => setLines(readGuestCart());
    sync();
    window.addEventListener(GUEST_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(GUEST_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return lines;
}

/** Full cart view (priced by the server for both guests and users). */
export function useCart() {
  const { user, isLoading: sessionLoading } = useSession();
  const guestLines = useGuestLines();
  const guestKey = JSON.stringify(guestLines);
  return useQuery({
    queryKey: user ? qk.cart : qk.guestCart(guestKey),
    enabled: !sessionLoading,
    queryFn: () =>
      user
        ? api<CartView>('/cart')
        : guestLines.length
          ? api<CartView>('/cart/preview', { method: 'POST', body: { items: guestLines } })
          : Promise.resolve<CartView>(emptyCart()),
    staleTime: 15_000,
  });
}

/** Header badge count (cheap). */
export function useCartCount(): number {
  const { user } = useSession();
  const guestLines = useGuestLines();
  const q = useQuery({
    queryKey: qk.cartCount,
    enabled: !!user,
    queryFn: () => api<{ count: number }>('/cart/count').then((r) => r.count),
    staleTime: 15_000,
  });
  return user ? (q.data ?? 0) : guestLines.reduce((s, l) => s + l.quantity, 0);
}

export function useAddToCart() {
  const { user } = useSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ variantId, quantity = 1 }: { variantId: string; quantity?: number }) => {
      if (user) return api<CartView>('/cart/items', { method: 'POST', body: { variantId, quantity } });
      const lines = readGuestCart();
      const existing = lines.find((l) => l.variantId === variantId);
      if (existing) existing.quantity = Math.min(10, existing.quantity + quantity);
      else lines.push({ variantId, quantity: Math.min(10, quantity) });
      writeGuestCart(lines);
      return null;
    },
    onSuccess: (data) => {
      if (data) qc.setQueryData(qk.cart, data);
      void qc.invalidateQueries({ queryKey: ['cart'] });
      toast.success('Added to cart');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function useUpdateCartLine() {
  const { user } = useSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ lineId, variantId, quantity }: { lineId: string; variantId: string; quantity: number }) => {
      if (user) {
        return quantity <= 0
          ? api<CartView>(`/cart/items/${lineId}`, { method: 'DELETE' })
          : api<CartView>(`/cart/items/${lineId}`, { method: 'PATCH', body: { quantity } });
      }
      const lines = readGuestCart()
        .map((l) => (l.variantId === variantId ? { ...l, quantity } : l))
        .filter((l) => l.quantity > 0);
      writeGuestCart(lines);
      return null;
    },
    onSuccess: (data) => {
      if (data) qc.setQueryData(qk.cart, data);
      void qc.invalidateQueries({ queryKey: ['cart'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function clearGuestCart(): void {
  writeGuestCart([]);
}

function emptyCart(): CartView {
  return {
    id: 'guest',
    items: [],
    coupon: null,
    warnings: [],
    summary: {
      itemCount: 0, itemsMrpPaise: 0, itemsTotalPaise: 0, productDiscountPaise: 0, couponDiscountPaise: 0,
      shippingPaise: 0, codFeePaise: 0, taxIncludedPaise: 0, totalPaise: 0, savingsPaise: 0,
      freeShippingThresholdPaise: 0, amountToFreeShippingPaise: 0,
    },
  };
}
