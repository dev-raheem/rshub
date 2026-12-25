'use client';

import { useRouter } from 'next/navigation';
import { createContext, useContext, useTransition, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface Nav {
  navigate: (href: string) => void;
  pending: boolean;
}
const Ctx = createContext<Nav | null>(null);

/**
 * Listing navigation: filters, sort and chips push a new URL (the single source of truth) inside a
 * transition, so the current results stay visible but dimmed while the server renders new ones.
 */
export function ListingNavProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const navigate = (href: string) => start(() => router.push(href, { scroll: false }));
  return <Ctx.Provider value={{ navigate, pending }}>{children}</Ctx.Provider>;
}

export function useListingNav(): Nav {
  const ctx = useContext(Ctx);
  const router = useRouter();
  return ctx ?? { navigate: (href) => router.push(href), pending: false };
}

/** Wraps the results: dims them and shows a progress bar while a new URL is loading. */
export function PendingResults({ children, className }: { children: ReactNode; className?: string }) {
  const { pending } = useListingNav();
  return (
    <div className={cn('relative', className)} aria-busy={pending}>
      {pending && (
        <div className="absolute inset-x-0 -top-3 h-0.5 overflow-hidden rounded-full bg-brand-100" role="progressbar" aria-label="Loading results">
          <div className="h-full w-full animate-pulse rounded-full bg-brand-600" />
        </div>
      )}
      <div className={cn('transition-opacity duration-200', pending && 'pointer-events-none opacity-50')}>{children}</div>
    </div>
  );
}
