import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AccountContentSkeleton, AccountGate } from '@/components/account/account-shell';
import { ReturnDetail } from '@/components/account/returns';

export const metadata: Metadata = { title: 'Return details' };

export default function Page() {
  return (
    <Suspense fallback={<AccountContentSkeleton />}>
      <AccountGate>
        <ReturnDetail />
      </AccountGate>
    </Suspense>
  );
}
