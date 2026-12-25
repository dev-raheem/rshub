import type { Metadata } from 'next';
import { OrdersView } from '@/components/admin/views/sales-views';

export const metadata: Metadata = { title: 'Orders' };

export default function Page() {
  return <OrdersView />;
}
