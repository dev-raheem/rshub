'use client';

import type { ReactNode } from 'react';
import { SellerGate } from './seller-gate';

/** Server pages render <Gated><View /></Gated>; the view only mounts once access is confirmed. */
export function Gated({ children, mode = 'approved' }: { children: ReactNode; mode?: 'approved' | 'any-seller' }) {
  return <SellerGate mode={mode}>{() => children}</SellerGate>;
}
