'use client';

import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ErrorState } from '@/components/ui/empty-state';
import { errorMessage } from '@/lib/api';

/** Renders loading / error (with retry) / data for a react-query result. */
export function QueryView<T>({ query, loading, children, errorTitle }: { query: UseQueryResult<T>; loading: ReactNode; children: (data: T) => ReactNode; errorTitle?: string }) {
  if (query.isPending) return <>{loading}</>;
  if (query.isError) return <ErrorState title={errorTitle ?? 'Couldn’t load this'} description={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  return <>{children(query.data)}</>;
}
