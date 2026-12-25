import type { Metadata } from 'next';
import { CategoriesView } from '@/components/admin/views/catalog-views';

export const metadata: Metadata = { title: 'Categories' };

export default function Page() {
  return <CategoriesView />;
}
