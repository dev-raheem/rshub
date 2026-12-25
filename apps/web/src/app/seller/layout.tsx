import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SellerShell } from '@/components/seller/shell/seller-shell';

export const metadata: Metadata = {
  title: { default: 'Seller Hub', template: '%s · RSHUB Seller' },
  robots: { index: false, follow: false },
};

export default function SellerLayout({ children }: LayoutProps<'/seller'>) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-gray-50" />}>
      <SellerShell>{children}</SellerShell>
    </Suspense>
  );
}
