'use client';

import type { AuthResponse, SessionUser } from '@rshub/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { mergeGuestCartIntoAccount } from './use-cart';

/** The signed-in user (null for guests). Never throws for guests. */
export function useSession() {
  const q = useQuery({
    queryKey: qk.session,
    queryFn: () => api<{ user: SessionUser | null }>('/auth/session').then((r) => r.user),
    staleTime: 60_000,
  });
  return { user: q.data ?? null, isLoading: q.isLoading, refetch: q.refetch };
}

/** Call after any successful login/register/OTP verify: caches the user and merges the guest cart. */
export function useOnAuthenticated() {
  const qc = useQueryClient();
  return async (res: AuthResponse) => {
    qc.setQueryData(qk.session, res.user);
    await mergeGuestCartIntoAccount().catch(() => undefined);
    await qc.invalidateQueries({ queryKey: qk.cart });
    await qc.invalidateQueries({ queryKey: qk.wishlistIds });
  };
}

export function useLogout() {
  const qc = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: () => api('/auth/logout', { method: 'POST' }),
    onSettled: async () => {
      qc.setQueryData(qk.session, null);
      qc.removeQueries({ queryKey: qk.cart });
      qc.removeQueries({ queryKey: qk.wishlistIds });
      router.push('/');
      router.refresh();
    },
  });
}

export function hasPermission(user: SessionUser | null, permission: string): boolean {
  return !!user?.permissions.includes(permission as never);
}
