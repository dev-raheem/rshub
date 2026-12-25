import type { Metadata } from 'next';
import { AccountGate } from '@/components/account/account-shell';
import { NotificationsView } from '@/components/account/notifications';

export const metadata: Metadata = { title: 'Notifications' };

export default function Page() {
  return (
    <AccountGate>
      <NotificationsView />
    </AccountGate>
  );
}
