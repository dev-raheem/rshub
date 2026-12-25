import type { Metadata } from 'next';
import { TicketDetailView } from '@/components/admin/views/system-views';

export const metadata: Metadata = { title: 'Ticket' };

export default async function Page(props: PageProps<'/admin/tickets/[id]'>) {
  const { id } = await props.params;
  return <TicketDetailView id={id} />;
}
