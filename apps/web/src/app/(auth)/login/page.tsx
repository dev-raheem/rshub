import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthFormSkeleton } from '@/components/auth/auth-ui';
import { LoginView } from '@/components/auth/login-view';

export const metadata: Metadata = {
  title: 'Sign in',
  description: 'Sign in to RSHUB with your mobile number (OTP) or email and password.',
  alternates: { canonical: '/login' },
};

export default function Page() {
  return (
    <Suspense fallback={<AuthFormSkeleton />}>
      <LoginView />
    </Suspense>
  );
}
