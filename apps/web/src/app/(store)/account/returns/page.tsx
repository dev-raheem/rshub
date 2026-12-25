import type { Metadata } from 'next';
import { AccountGate } from '@/components/account/account-shell';
import { ReturnsList } from '@/components/account/returns';

export const metadata: Metadata = { title: 'Returns & refunds' };

export default function Page() {
  return (
    <AccountGate>
      <ReturnsList />
    </AccountGate>
  );
}
