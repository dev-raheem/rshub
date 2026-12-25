import type { Metadata } from 'next';
import { CommissionsView } from '@/components/admin/views/finance-content-views';

export const metadata: Metadata = { title: 'Commissions' };

export default function Page() {
  return <CommissionsView />;
}
