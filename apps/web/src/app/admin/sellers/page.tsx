import type { Metadata } from 'next';
import { SellersView } from '@/components/admin/views/people-views';

export const metadata: Metadata = { title: 'Sellers' };

export default function Page() {
  return <SellersView />;
}
