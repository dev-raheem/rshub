import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthFormSkeleton } from '@/components/auth/auth-ui';
import { ForgotPasswordView } from '@/components/auth/password-reset-views';

export const metadata: Metadata = {
  title: 'Forgot password',
  description: 'Reset your RSHUB account password.',
  alternates: { canonical: '/forgot-password' },
};

export default function Page() {
  return (
    <Suspense fallback={<AuthFormSkeleton />}>
      <ForgotPasswordView />
    </Suspense>
  );
}
