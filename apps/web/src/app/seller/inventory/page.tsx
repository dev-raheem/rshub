import type { Metadata } from 'next';
import { Gated } from '@/components/seller/shell/gated';
import { SellerInventoryView } from '@/components/seller/views/seller-ops';

export const metadata: Metadata = { title: 'Inventory' };

export default function Page() {
  return (
    <Gated>
      <SellerInventoryView />
    </Gated>
  );
}
