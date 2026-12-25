import type { Metadata } from 'next';
import { Suspense } from 'react';
import { OrderSuccessPage, SuccessSkeleton } from '@/components/checkout/order-success-view';

export const metadata: Metadata = {
  title: 'Order confirmed',
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <Suspense fallback={<SuccessSkeleton />}>
      <OrderSuccessPage />
    </Suspense>
  );
}
