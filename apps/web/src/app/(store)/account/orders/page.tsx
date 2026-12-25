import type { Metadata } from 'next';
import { AccountGate } from '@/components/account/account-shell';
import { OrdersList } from '@/components/account/orders/orders-list';

export const metadata: Metadata = { title: 'Orders' };

export default function Page() {
  return (
    <AccountGate>
      <OrdersList />
    </AccountGate>
  );
}
