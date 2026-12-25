import type { Metadata } from 'next';
import { BannersView } from '@/components/admin/views/finance-content-views';

export const metadata: Metadata = { title: 'Banners' };

export default function Page() {
  return <BannersView />;
}
