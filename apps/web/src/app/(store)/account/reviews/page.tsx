import type { Metadata } from 'next';
import { AccountGate } from '@/components/account/account-shell';
import { MyReviewsView } from '@/components/account/reviews';

export const metadata: Metadata = { title: 'My reviews' };

export default function Page() {
  return (
    <AccountGate>
      <MyReviewsView />
    </AccountGate>
  );
}
