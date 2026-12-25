import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CheckoutPage, CheckoutSkeleton } from '@/components/checkout/checkout-view';

export const metadata: Metadata = {
  title: 'Checkout',
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <Suspense fallback={<CheckoutSkeleton />}>
      <CheckoutPage />
    </Suspense>
  );
}
