import type { Metadata } from 'next';
import { BroadcastView } from '@/components/admin/views/system-views';

export const metadata: Metadata = { title: 'Notifications broadcast' };

export default function Page() {
  return <BroadcastView />;
}
