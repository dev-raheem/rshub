import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PanelSkeleton } from '@/components/seller/shell/panel-skeleton';
import { Gated } from '@/components/seller/shell/gated';
import { ProductEditorView } from '@/components/seller/views/seller-catalog';

export const metadata: Metadata = { title: 'Edit product' };

async function Content({ params }: { params: PageProps<'/seller/products/[id]'>['params'] }) {
  const { id } = await params;
  return <ProductEditorView id={id} />;
}

export default function Page(props: PageProps<'/seller/products/[id]'>) {
  return (
    <Gated>
      <Suspense fallback={<PanelSkeleton />}>
        <Content params={props.params} />
      </Suspense>
    </Gated>
  );
}
