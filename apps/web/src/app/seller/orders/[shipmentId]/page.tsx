import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PanelSkeleton } from '@/components/seller/shell/panel-skeleton';
import { Gated } from '@/components/seller/shell/gated';
import { SellerOrderDetailView } from '@/components/seller/views/seller-ops';

export const metadata: Metadata = { title: 'Order' };

async function Content({ params }: { params: PageProps<'/seller/orders/[shipmentId]'>['params'] }) {
  const { shipmentId } = await params;
  return <SellerOrderDetailView id={shipmentId} />;
}

export default function Page(props: PageProps<'/seller/orders/[shipmentId]'>) {
  return (
    <Gated>
      <Suspense fallback={<PanelSkeleton />}>
        <Content params={props.params} />
      </Suspense>
    </Gated>
  );
}
