import type { Metadata } from 'next';
import { Gated } from '@/components/seller/shell/gated';
import { SellerProductsView } from '@/components/seller/views/seller-catalog';

export const metadata: Metadata = { title: 'Products' };

export default function Page() {
  return (
    <Gated>
      <SellerProductsView />
    </Gated>
  );
}
