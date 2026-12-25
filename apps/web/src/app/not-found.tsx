import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/brand/logo';
import { NotFoundPanel } from '@/components/store/common/not-found-panel';

export const metadata: Metadata = { title: 'Page not found', robots: { index: false } };

/** Root 404 (URLs outside every route group). */
export default function NotFound() {
  return (
    <>
      <header className="border-b border-gray-100 bg-white">
        <div className="container-page flex h-16 items-center">
          <Link href="/" aria-label="RSHUB home">
            <Logo />
          </Link>
        </div>
      </header>
      <main id="main" className="container-page flex flex-1 items-center justify-center py-16">
        <NotFoundPanel />
      </main>
    </>
  );
}
