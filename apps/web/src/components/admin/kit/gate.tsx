'use client';

import { Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { EmptyState } from '@/components/ui/empty-state';
import { useCan } from '../hooks/use-admin';

/** Renders children only when the user holds `permission`; otherwise an explanation (deep links). */
export function Gate({ permission, children }: { permission: string; children: ReactNode }) {
  const can = useCan();
  if (!can(permission)) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white shadow-card">
        <EmptyState
          icon={<Lock />}
          title="You don’t have access to this page"
          description={
            <>
              It needs the <code className="rounded bg-gray-100 px-1 py-0.5 text-xs">{permission}</code> permission. Ask a Super Admin to update your role.
            </>
          }
        />
      </div>
    );
  }
  return <>{children}</>;
}
