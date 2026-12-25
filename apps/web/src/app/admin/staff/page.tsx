import type { Metadata } from 'next';
import { StaffView } from '@/components/admin/views/people-views';

export const metadata: Metadata = { title: 'Staff & roles' };

export default function Page() {
  return <StaffView />;
}
