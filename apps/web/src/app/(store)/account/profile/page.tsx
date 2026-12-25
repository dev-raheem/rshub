import type { Metadata } from 'next';
import { AccountGate } from '@/components/account/account-shell';
import { ProfileView } from '@/components/account/profile';

export const metadata: Metadata = { title: 'Profile' };

export default function Page() {
  return (
    <AccountGate>
      <ProfileView />
    </AccountGate>
  );
}
