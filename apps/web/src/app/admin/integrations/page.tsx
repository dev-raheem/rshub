import type { Metadata } from 'next';
import { IntegrationsView } from '@/components/admin/views/system-views';

export const metadata: Metadata = { title: 'Integrations' };

export default function Page() {
  return <IntegrationsView />;
}
