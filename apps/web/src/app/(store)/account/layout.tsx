import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AccountShell, AccountShellSkeleton } from '@/components/account/account-shell';

export const metadata: Metadata = {
  title: { default: 'My account', template: '%s · My account | RSHUB' },
  robots: { index: false, follow: false },
};

export default function AccountLayout({ children }: LayoutProps<'/account'>) {
  return (
    <Suspense fallback={<AccountShellSkeleton />}>
      <AccountShell>{children}</AccountShell>
    </Suspense>
  );
}
