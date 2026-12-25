import type { Metadata } from 'next';
import { DashboardView } from '@/components/seller/dashboard/dashboard-view';
import { Gated } from '@/components/seller/shell/gated';

export const metadata: Metadata = { title: 'Dashboard' };

export default function SellerDashboardPage() {
  return (
    <Gated>
      <DashboardView />
    </Gated>
  );
}
