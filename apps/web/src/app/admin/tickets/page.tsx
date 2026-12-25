import type { Metadata } from 'next';
import { TicketsView } from '@/components/admin/views/system-views';

export const metadata: Metadata = { title: 'Support tickets' };

export default function Page() {
  return <TicketsView />;
}
