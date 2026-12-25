import type { Metadata } from 'next';
import { Gated } from '@/components/seller/shell/gated';
import { SellerOrdersView } from '@/components/seller/views/seller-ops';

export const metadata: Metadata = { title: 'Orders' };

export default function Page() {
  return (
    <Gated>
      <SellerOrdersView />
    </Gated>
  );
}
