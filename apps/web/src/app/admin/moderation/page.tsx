import type { Metadata } from 'next';
import { ProductsView } from '@/components/admin/views/catalog-views';

export const metadata: Metadata = { title: 'Moderation queue' };

export default function Page() {
  return <ProductsView moderation />;
}
