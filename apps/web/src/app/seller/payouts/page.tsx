import type { Metadata } from 'next';
import { Gated } from '@/components/seller/shell/gated';
import { SellerPayoutsView } from '@/components/seller/views/seller-business';

export const metadata: Metadata = { title: 'Payouts' };

export default function Page() {
  return (
    <Gated>
      <SellerPayoutsView />
    </Gated>
  );
}
