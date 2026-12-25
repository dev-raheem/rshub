import type { Metadata } from 'next';
import { Gated } from '@/components/seller/shell/gated';
import { SellerReturnsView } from '@/components/seller/views/seller-ops';

export const metadata: Metadata = { title: 'Returns' };

export default function Page() {
  return (
    <Gated>
      <SellerReturnsView />
    </Gated>
  );
}
