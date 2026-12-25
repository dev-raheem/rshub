'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useMemo } from 'react';
import { intParam, mergeSearch, type QueryValue } from '../lib/url-state';

/**
 * List state (page, filters, sort) kept in the URL so admin views are shareable and survive reloads.
 * `set` replaces history (no back-button spam) and resets `page` unless it is part of the update.
 */
export function useUrlState() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const search = sp.toString();

  const set = useCallback(
    (updates: Record<string, QueryValue>, opts: { resetPage?: boolean } = {}) => {
      const next = mergeSearch(search, updates, opts);
      router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false });
    },
    [router, pathname, search],
  );

  const get = useCallback((key: string) => sp.get(key) ?? '', [sp]);
  const page = useMemo(() => intParam(sp.get('page'), 1), [sp]);

  return { sp, get, set, page, search };
}
