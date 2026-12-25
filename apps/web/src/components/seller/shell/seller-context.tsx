'use client';

import { createContext, useContext } from 'react';
import type { SellerAccount } from '../lib/types';

export const SellerAccountContext = createContext<SellerAccount | null>(null);

/** The current (approved) seller account inside <SellerGate>. */
export function useCurrentSeller(): SellerAccount {
  const s = useContext(SellerAccountContext);
  if (!s) throw new Error('useCurrentSeller must be used inside <SellerGate>');
  return s;
}
