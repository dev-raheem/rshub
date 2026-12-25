'use client';

import { Home, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { useEffect } from 'react';
import { Button } from '@/components/ui/button';

/** Branded error boundary for storefront pages (header and footer stay visible). */
export default function StoreError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main id="main" className="container-page flex flex-1 items-center justify-center py-16">
      <div role="alert" className="max-w-lg text-center">
        <p className="font-display text-6xl font-extrabold text-brand-600">Oops</p>
        <h1 className="mt-3 font-display text-2xl font-extrabold text-navy-900 sm:text-3xl">
          Something went wrong on our side
        </h1>
        <p className="mt-2 text-sm text-gray-600">
          This page could not be loaded right now. Your cart and wishlist are safe. Please try again
          in a moment.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button variant="secondary" onClick={() => retry()}>
            <RotateCcw className="size-4" aria-hidden /> Try again
          </Button>
          <Button variant="outline" asChild>
            <Link href="/">
              <Home className="size-4" aria-hidden /> Go to home
            </Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
