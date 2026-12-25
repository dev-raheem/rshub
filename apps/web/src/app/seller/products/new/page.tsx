import type { Metadata } from 'next';
import { Gated } from '@/components/seller/shell/gated';
import { ProductEditorView } from '@/components/seller/views/seller-catalog';

export const metadata: Metadata = { title: 'Add product' };

export default function Page() {
  return (
    <Gated>
      <ProductEditorView />
    </Gated>
  );
}
