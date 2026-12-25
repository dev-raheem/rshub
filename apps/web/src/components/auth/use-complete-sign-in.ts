'use client';

import type { AuthResponse } from '@rshub/shared';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useOnAuthenticated } from '@/hooks/use-session';
import { firstName } from '../account/format';

/** Finishes any successful sign-in: caches the session, merges the guest cart, then navigates. */
export function useCompleteSignIn(next: string) {
  const onAuthenticated = useOnAuthenticated();
  const router = useRouter();
  return async (res: AuthResponse, message?: string) => {
    await onAuthenticated(res);
    toast.success(message ?? `Welcome back, ${firstName(res.user.name)}!`);
    router.replace(next);
  };
}
