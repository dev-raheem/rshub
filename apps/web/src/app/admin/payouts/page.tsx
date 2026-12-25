import type { Metadata } from 'next';
import { PayoutsView } from '@/components/admin/views/finance-content-views';

export const metadata: Metadata = { title: 'Payouts' };

export default function Page() {
  return <PayoutsView />;
}
