import type { Metadata } from 'next';
import { NotFoundPanel } from '@/components/store/common/not-found-panel';

export const metadata: Metadata = { title: 'Page not found', robots: { index: false } };

export default function StoreNotFound() {
  return (
    <main id="main" className="container-page flex flex-1 items-center justify-center py-16">
      <NotFoundPanel />
    </main>
  );
}
