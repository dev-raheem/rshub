'use client';

import { RotateCcw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { Button } from '@/components/ui/button';

/** Re-renders the current server route (retry for server-rendered error states). */
export function RefreshButton({ label = 'Try again' }: { label?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button variant="outline" loading={pending} onClick={() => start(() => router.refresh())}>
      {!pending && <RotateCcw className="size-4" aria-hidden />}
      {label}
    </Button>
  );
}
