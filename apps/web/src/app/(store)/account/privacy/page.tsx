import type { Metadata } from 'next';
import { AccountGate } from '@/components/account/account-shell';
import { PrivacyView } from '@/components/account/privacy';

export const metadata: Metadata = { title: 'Privacy & data' };

export default function Page() {
  return (
    <AccountGate>
      <PrivacyView />
    </AccountGate>
  );
}
