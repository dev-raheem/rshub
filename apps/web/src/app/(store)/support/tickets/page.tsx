import type { Metadata } from 'next';
import { TicketsListView } from '@/components/account/support/tickets';

export const metadata: Metadata = { title: 'My support tickets', robots: { index: false, follow: false } };

export default function Page() {
  return <TicketsListView />;
}
