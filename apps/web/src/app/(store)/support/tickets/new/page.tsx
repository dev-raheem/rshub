import type { Metadata } from 'next';
import { Suspense } from 'react';
import { NewTicketView } from '@/components/account/support/tickets';

export const metadata: Metadata = { title: 'Raise a support ticket', robots: { index: false, follow: false } };

export default function Page() {
  return (
    <Suspense fallback={<div className="container-page max-w-4xl py-8"><div className="skeleton h-96 w-full rounded-2xl" /></div>}>
      <NewTicketView />
    </Suspense>
  );
}
