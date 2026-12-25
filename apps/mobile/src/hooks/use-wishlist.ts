import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Alert } from 'react-native';

import { api, errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { qk } from '@/lib/query-keys';
import { useAuth } from '@/providers/auth';

export function useWishlistIds() {
  const { isAuthenticated } = useAuth();
  const q = useQuery({
    queryKey: qk.wishlistIds,
    queryFn: () => api.get<{ productIds: string[] }>('/wishlist/ids'),
    enabled: isAuthenticated,
    staleTime: 60_000,
  });
  return new Set(isAuthenticated ? (q.data?.productIds ?? []) : []);
}

export function useToggleWishlist() {
  const qc = useQueryClient();
  const { isAuthenticated } = useAuth();
  const m = useMutation({
    mutationFn: async ({ productId, saved }: { productId: string; saved: boolean }) => {
      if (saved) await api.del(`/wishlist/${productId}`);
      else await api.post('/wishlist', { productId });
    },
    onMutate: async ({ productId, saved }) => {
      haptic.tap();
      await qc.cancelQueries({ queryKey: qk.wishlistIds });
      const prev = qc.getQueryData<{ productIds: string[] }>(qk.wishlistIds);
      const ids = new Set(prev?.productIds ?? []);
      if (saved) ids.delete(productId);
      else ids.add(productId);
      qc.setQueryData(qk.wishlistIds, { productIds: [...ids] });
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.wishlistIds, ctx.prev);
      haptic.error();
      Alert.alert('Wishlist not updated', errorMessage(e));
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: qk.wishlist });
    },
  });
  return (productId: string, saved: boolean) => {
    if (!isAuthenticated) {
      router.push('/login?reason=wishlist');
      return;
    }
    m.mutate({ productId, saved });
  };
}
