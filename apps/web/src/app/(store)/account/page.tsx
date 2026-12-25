import type { Metadata } from 'next';
import { AccountGate } from '@/components/account/account-shell';
import { AccountOverview } from '@/components/account/overview';

export const metadata: Metadata = { title: { absolute: 'My account | RSHUB' } };

export default function Page() {
  return (
    <AccountGate>
      <AccountOverview />
    </AccountGate>
  );
}
