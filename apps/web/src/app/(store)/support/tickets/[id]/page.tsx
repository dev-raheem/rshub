import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TicketDetailView } from '@/components/account/support/tickets';

export const metadata: Metadata = { title: 'Support ticket', robots: { index: false, follow: false } };

export default function Page() {
  return (
    <Suspense fallback={<div className="container-page max-w-4xl py-8"><div className="skeleton h-[28rem] w-full rounded-2xl" /></div>}>
      <TicketDetailView />
    </Suspense>
  );
}
