import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageSkeleton } from '@/components/admin/kit/page-skeleton';
import { AdminShell, ShellSkeleton } from '@/components/admin/shell/admin-shell';

export const metadata: Metadata = {
  title: { default: 'RSHUB Admin', template: '%s · RSHUB Admin' },
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminLayout({ children }: LayoutProps<'/admin'>) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <AdminShell>
        <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
      </AdminShell>
    </Suspense>
  );
}
