import type { CartView } from '@rshub/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api';
import { guestCart, useGuestCart } from '@/lib/guest-cart';
import { haptic } from '@/lib/haptics';
import { qk } from '@/lib/query-keys';
import { useAuth } from '@/providers/auth';

/** Account cart (GET /cart) when signed in; otherwise the AsyncStorage guest cart priced by POST /cart/preview. */
export function useCart() {
  const { isAuthenticated, status } = useAuth();
  const guest = useGuestCart();
  const server = useQuery({
    queryKey: qk.cart,
    queryFn: () => api.get<CartView>('/cart'),
    enabled: isAuthenticated,
  });
  const preview = useQuery({
    queryKey: qk.guestCart(guest.items, guest.couponCode),
    queryFn: () =>
      api.post<CartView>('/cart/preview', { items: guest.items, couponCode: guest.couponCode }, { anonymous: true }),
    enabled: status === 'guest' && guest.hydrated,
    placeholderData: (prev) => prev,
  });
  return isAuthenticated ? server : preview;
}

export function useCartCount(): number {
  const { isAuthenticated } = useAuth();
  const guest = useGuestCart();
  const q = useQuery({
    queryKey: qk.cartCount,
    queryFn: () => api.get<{ count: number }>('/cart/count'),
    enabled: isAuthenticated,
  });
  if (isAuthenticated) return q.data?.count ?? 0;
  return guest.items.reduce((s, i) => s + i.quantity, 0);
}

export function useCartActions() {
  const qc = useQueryClient();
  const { isAuthenticated } = useAuth();

  const settle = (cart?: CartView) => {
    if (cart && isAuthenticated) qc.setQueryData(qk.cart, cart);
    void qc.invalidateQueries({ queryKey: qk.cartCount });
    if (isAuthenticated) void qc.invalidateQueries({ queryKey: qk.cart, exact: true });
  };

  const add = useMutation({
    mutationFn: async (v: { variantId: string; quantity?: number }) => {
      if (!isAuthenticated) {
        guestCart.add(v.variantId, v.quantity ?? 1);
        return undefined;
      }
      return api.post<CartView>('/cart/items', { variantId: v.variantId, quantity: v.quantity ?? 1 });
    },
    onSuccess: (cart) => {
      haptic.success();
      settle(cart);
    },
    onError: () => haptic.error(),
  });

  const update = useMutation({
    mutationFn: async (v: { lineId: string; variantId: string; quantity: number }) => {
      if (!isAuthenticated) {
        guestCart.setQty(v.variantId, v.quantity);
        return undefined;
      }
      return api.patch<CartView>(`/cart/items/${v.lineId}`, { quantity: v.quantity });
    },
    onSuccess: settle,
  });

  const remove = useMutation({
    mutationFn: async (v: { lineId: string; variantId: string }) => {
      if (!isAuthenticated) {
        guestCart.remove(v.variantId);
        return undefined;
      }
      return api.del<CartView>(`/cart/items/${v.lineId}`);
    },
    onSuccess: (cart) => {
      haptic.tap();
      settle(cart);
    },
  });

  const applyCoupon = useMutation({
    mutationFn: async (code: string) => {
      const normalized = code.trim().toUpperCase();
      if (!isAuthenticated) {
        // validate against the server before storing it for the guest preview
        const res = await api.post<CartView>(
          '/cart/preview',
          { items: guestCart.get().items, couponCode: normalized },
          { anonymous: true },
        );
        if (!res.coupon?.applied) throw new Error(res.coupon?.message ?? 'This coupon cannot be applied');
        guestCart.setCoupon(normalized);
        return undefined;
      }
      return api.post<CartView>('/cart/coupon', { code: normalized });
    },
    onSuccess: (cart) => {
      haptic.success();
      settle(cart);
    },
    onError: () => haptic.error(),
  });

  const removeCoupon = useMutation({
    mutationFn: async () => {
      if (!isAuthenticated) {
        guestCart.setCoupon(null);
        return undefined;
      }
      return api.del<CartView>('/cart/coupon');
    },
    onSuccess: settle,
  });

  return { add, update, remove, applyCoupon, removeCoupon };
}
