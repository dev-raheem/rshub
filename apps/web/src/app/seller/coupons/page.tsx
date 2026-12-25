import type { Metadata } from 'next';
import { Gated } from '@/components/seller/shell/gated';
import { SellerCouponsView } from '@/components/seller/views/seller-business';

export const metadata: Metadata = { title: 'Coupons' };

export default function Page() {
  return (
    <Gated>
      <SellerCouponsView />
    </Gated>
  );
}
