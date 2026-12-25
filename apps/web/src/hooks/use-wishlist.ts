'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { useSession } from './use-session';

/** Wishlisted product ids (for heart icons). Guests get an empty set. */
export function useWishlistIds(): Set<string> {
  const { user } = useSession();
  const q = useQuery({
    queryKey: qk.wishlistIds,
    enabled: !!user,
    queryFn: () => api<{ productIds: string[] }>('/wishlist/ids').then((r) => r.productIds),
    staleTime: 60_000,
  });
  return new Set(q.data ?? []);
}

/** Toggle a product in the wishlist; guests are sent to login and come back. */
export function useToggleWishlist() {
  const { user } = useSession();
  const qc = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  return useMutation({
    mutationFn: async ({ productId, inWishlist }: { productId: string; inWishlist: boolean }) => {
      if (!user) {
        router.push(`/login?next=${encodeURIComponent(pathname)}`);
        return 'redirect' as const;
      }
      if (inWishlist) await api(`/wishlist/${productId}`, { method: 'DELETE' });
      else await api('/wishlist', { method: 'POST', body: { productId } });
      return inWishlist ? ('removed' as const) : ('added' as const);
    },
    onMutate: async ({ productId, inWishlist }) => {
      if (!user) return;
      await qc.cancelQueries({ queryKey: qk.wishlistIds });
      const prev = qc.getQueryData<string[]>(qk.wishlistIds) ?? [];
      qc.setQueryData(qk.wishlistIds, inWishlist ? prev.filter((id) => id !== productId) : [...prev, productId]);
      return { prev };
    },
    onError: (err, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.wishlistIds, ctx.prev);
      toast.error(errorMessage(err));
    },
    onSuccess: (result) => {
      if (result === 'added') toast.success('Saved to your wishlist');
      if (result !== 'redirect') void qc.invalidateQueries({ queryKey: ['wishlist'] });
    },
  });
}
