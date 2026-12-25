import type { Metadata } from 'next';
import { AccountGate } from '@/components/account/account-shell';
import { AddressesView } from '@/components/account/addresses';

export const metadata: Metadata = { title: 'Addresses' };

export default function Page() {
  return (
    <AccountGate>
      <AddressesView />
    </AccountGate>
  );
}
