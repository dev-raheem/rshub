import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AccountGate } from '@/components/account/account-shell';
import { OrderDetailSkeleton, OrderDetailView } from '@/components/account/orders/order-detail';

export const metadata: Metadata = { title: 'Order details' };

export default function Page() {
  return (
    <Suspense fallback={<OrderDetailSkeleton />}>
      <AccountGate>
        <OrderDetailView />
      </AccountGate>
    </Suspense>
  );
}
