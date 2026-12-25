import type { Metadata } from 'next';
import { Gated } from '@/components/seller/shell/gated';
import { SellerProfileView } from '@/components/seller/views/seller-business';

export const metadata: Metadata = { title: 'Store profile' };

export default function Page() {
  return (
    <Gated mode="any-seller">
      <SellerProfileView />
    </Gated>
  );
}
