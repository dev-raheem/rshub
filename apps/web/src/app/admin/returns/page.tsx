import type { Metadata } from 'next';
import { ReturnsView } from '@/components/admin/views/sales-views';

export const metadata: Metadata = { title: 'Returns' };

export default function Page() {
  return <ReturnsView />;
}
