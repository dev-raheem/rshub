import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthFormSkeleton } from '@/components/auth/auth-ui';
import { VerifyEmailView } from '@/components/auth/verify-email-view';

export const metadata: Metadata = {
  title: 'Verify email',
  description: 'Confirm your RSHUB email address.',
  alternates: { canonical: '/verify-email' },
};

export default function Page() {
  return (
    <Suspense fallback={<AuthFormSkeleton />}>
      <VerifyEmailView />
    </Suspense>
  );
}
