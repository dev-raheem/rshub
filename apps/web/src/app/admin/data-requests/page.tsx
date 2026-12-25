import type { Metadata } from 'next';
import { DataRequestsView } from '@/components/admin/views/system-views';

export const metadata: Metadata = { title: 'Data requests' };

export default function Page() {
  return <DataRequestsView />;
}
