import type { Metadata } from 'next';
import { Gated } from '@/components/seller/shell/gated';
import { SellerHelpView } from '@/components/seller/views/seller-business';

export const metadata: Metadata = { title: 'Help' };

export default function Page() {
  return (
    <Gated mode="any-seller">
      <SellerHelpView />
    </Gated>
  );
}
