import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PanelSkeleton } from '@/components/seller/shell/panel-skeleton';
import { Gated } from '@/components/seller/shell/gated';
import { SellerPayoutDetailView } from '@/components/seller/views/seller-business';

export const metadata: Metadata = { title: 'Payout' };

async function Content({ params }: { params: PageProps<'/seller/payouts/[id]'>['params'] }) {
  const { id } = await params;
  return <SellerPayoutDetailView id={id} />;
}

export default function Page(props: PageProps<'/seller/payouts/[id]'>) {
  return (
    <Gated>
      <Suspense fallback={<PanelSkeleton />}>
        <Content params={props.params} />
      </Suspense>
    </Gated>
  );
}
