import type { Metadata } from 'next';
import { InvoicesView } from '@/components/admin/views/sales-views';

export const metadata: Metadata = { title: 'GST invoices' };

export default function Page() {
  return <InvoicesView />;
}
