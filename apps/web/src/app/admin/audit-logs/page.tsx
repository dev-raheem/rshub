import type { Metadata } from 'next';
import { AuditLogsView } from '@/components/admin/views/system-views';

export const metadata: Metadata = { title: 'Audit logs' };

export default function Page() {
  return <AuditLogsView />;
}
