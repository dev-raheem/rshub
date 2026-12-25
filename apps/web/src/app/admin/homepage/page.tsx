import type { Metadata } from 'next';
import { HomepageView } from '@/components/admin/views/finance-content-views';

export const metadata: Metadata = { title: 'Homepage' };

export default function Page() {
  return <HomepageView />;
}
