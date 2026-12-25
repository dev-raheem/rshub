import type { Metadata } from 'next';
import { AccountGate } from '@/components/account/account-shell';
import { SecurityView } from '@/components/account/security';

export const metadata: Metadata = { title: 'Login & security' };

export default function Page() {
  return (
    <AccountGate>
      <SecurityView />
    </AccountGate>
  );
}
