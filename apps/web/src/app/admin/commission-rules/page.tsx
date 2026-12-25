import type { Metadata } from 'next';
import { CommissionRulesView } from '@/components/admin/views/finance-content-views';

export const metadata: Metadata = { title: 'Commission rules' };

export default function Page() {
  return <CommissionRulesView />;
}
