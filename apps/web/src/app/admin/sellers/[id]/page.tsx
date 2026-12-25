import type { Metadata } from 'next';
import { SellerDetailView } from '@/components/admin/views/people-views';

export const metadata: Metadata = { title: 'Seller' };

export default async function Page(props: PageProps<'/admin/sellers/[id]'>) {
  const { id } = await props.params;
  return <SellerDetailView id={id} />;
}
