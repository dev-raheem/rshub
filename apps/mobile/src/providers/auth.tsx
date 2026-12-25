import type { AuthResponse, CartView, SessionUser } from '@rshub/shared';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { api, ApiError, onUnauthorized } from '@/lib/api';
import { guestCart } from '@/lib/guest-cart';
import { registerForPush, unregisterPush } from '@/lib/push';
import { qk } from '@/lib/query-keys';
import { sessionStore } from '@/lib/session-store';
import { getJSON, KEYS, remove, setJSON } from '@/lib/storage';

type Status = 'loading' | 'authenticated' | 'guest';

interface AuthContextValue {
  status: Status;
  user: SessionUser | null;
  isAuthenticated: boolean;
  /** store the token from an AuthResponse, merge the guest cart and register for push */
  completeSignIn: (res: AuthResponse) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
  setUser: (u: SessionUser) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUserState] = useState<SessionUser | null>(null);
  const booted = useRef(false);

  const setUser = useCallback((u: SessionUser | null) => {
    setUserState(u);
    if (u) void setJSON(KEYS.cachedUser, u);
    else void remove(KEYS.cachedUser);
  }, []);

  const toGuest = useCallback(() => {
    setUser(null);
    setStatus('guest');
  }, [setUser]);

  // Restore the session on launch.
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    (async () => {
      await guestCart.hydrate();
      const token = await sessionStore.load();
      if (!token) return toGuest();
      try {
        const res = await api.get<{ user: SessionUser | null }>('/auth/session');
        if (res.user) {
          setUser(res.user);
          setStatus('authenticated');
          void registerForPush({ prompt: false });
        } else {
          await sessionStore.clear();
          toGuest();
        }
      } catch (e) {
        // Offline: keep the stored session and show the cached profile.
        if (e instanceof ApiError && e.isNetwork) {
          const cached = await getJSON<SessionUser | null>(KEYS.cachedUser, null);
          if (cached) {
            setUserState(cached);
            setStatus('authenticated');
            return;
          }
        }
        if (!(e instanceof ApiError && e.isNetwork)) await sessionStore.clear();
        toGuest();
      }
    })();
  }, [setUser, toGuest]);

  // Token revoked/expired → drop to guest.
  useEffect(() => {
    onUnauthorized(() => {
      toGuest();
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'home' && q.queryKey[0] !== 'categories' });
    });
    return () => onUnauthorized(null);
  }, [qc, toGuest]);

  const completeSignIn = useCallback(
    async (res: AuthResponse) => {
      if (!res.token) throw new Error('Sign-in did not return a session token. Please update the app.');
      await sessionStore.set(res.token);
      setUser(res.user);
      setStatus('authenticated');
      const { items, couponCode } = guestCart.get();
      if (items.length) {
        let merged = false;
        try {
          // POST /cart/merge is not idempotent: call it once and clear the local cart right after.
          const cart = await api.post<CartView>('/cart/merge', { items: items.slice(0, 50) });
          qc.setQueryData(qk.cart, cart);
          merged = true;
          guestCart.clear();
        } catch {
          // keep the guest cart so nothing is lost; it is merged again at the next sign-in
        }
        // carry over a coupon the guest applied: the real (per-user) check happens now
        if (merged && couponCode) {
          try {
            qc.setQueryData(qk.cart, await api.post<CartView>('/cart/coupon', { code: couponCode }));
          } catch {
            // no longer valid for this account; the cart simply shows no coupon
          }
        }
      }
      await qc.invalidateQueries();
      void registerForPush({ prompt: true });
    },
    [qc, setUser],
  );

  const signOut = useCallback(async () => {
    await unregisterPush();
    try {
      await api.post('/auth/logout');
    } catch {
      // the token is discarded locally regardless
    }
    await sessionStore.clear();
    toGuest();
    qc.clear();
  }, [qc, toGuest]);

  const refreshUser = useCallback(async () => {
    const res = await api.get<{ user: SessionUser | null }>('/auth/session');
    if (res.user) setUser(res.user);
  }, [setUser]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      isAuthenticated: status === 'authenticated',
      completeSignIn,
      signOut,
      refreshUser,
      setUser: (u: SessionUser) => setUser(u),
    }),
    [status, user, completeSignIn, signOut, refreshUser, setUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
