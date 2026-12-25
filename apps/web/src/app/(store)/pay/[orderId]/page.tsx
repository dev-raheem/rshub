import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PayPage, PaySkeleton } from '@/components/checkout/pay-view';

export const metadata: Metadata = {
  title: 'Complete payment',
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <Suspense fallback={<PaySkeleton />}>
      <PayPage />
    </Suspense>
  );
}
