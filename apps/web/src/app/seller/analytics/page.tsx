import type { Metadata } from 'next';
import { Gated } from '@/components/seller/shell/gated';
import { SellerAnalyticsView } from '@/components/seller/views/seller-business';

export const metadata: Metadata = { title: 'Analytics' };

export default function Page() {
  return (
    <Gated>
      <SellerAnalyticsView />
    </Gated>
  );
}
