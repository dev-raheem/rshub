import type { Metadata } from 'next';
import { OrderDetailView } from '@/components/admin/views/sales-views';

export const metadata: Metadata = { title: 'Order' };

export default async function Page(props: PageProps<'/admin/orders/[id]'>) {
  const { id } = await props.params;
  return <OrderDetailView id={id} />;
}
