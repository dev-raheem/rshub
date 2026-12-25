import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CartSkeleton, CartView } from '@/components/cart/cart-view';

export const metadata: Metadata = {
  title: 'Shopping cart',
  description: 'Review the items in your RSHUB cart, apply coupons and check out securely.',
  alternates: { canonical: '/cart' },
  robots: { index: false, follow: true },
};

export default function CartPage() {
  return (
    <Suspense fallback={<CartSkeleton />}>
      <CartView />
    </Suspense>
  );
}
