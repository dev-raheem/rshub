import type { Metadata } from 'next';
import { Gated } from '@/components/seller/shell/gated';
import { SellerCommissionsView } from '@/components/seller/views/seller-business';

export const metadata: Metadata = { title: 'Commissions' };

export default function Page() {
  return (
    <Gated>
      <SellerCommissionsView />
    </Gated>
  );
}
