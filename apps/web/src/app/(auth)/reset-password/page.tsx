import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthFormSkeleton } from '@/components/auth/auth-ui';
import { ResetPasswordView } from '@/components/auth/password-reset-views';

export const metadata: Metadata = {
  title: 'Reset password',
  description: 'Choose a new password for your RSHUB account.',
  alternates: { canonical: '/reset-password' },
};

export default function Page() {
  return (
    <Suspense fallback={<AuthFormSkeleton />}>
      <ResetPasswordView />
    </Suspense>
  );
}
