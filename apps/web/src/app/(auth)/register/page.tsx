import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthFormSkeleton } from '@/components/auth/auth-ui';
import { RegisterView } from '@/components/auth/register-view';

export const metadata: Metadata = {
  title: 'Create account',
  description: 'Create your RSHUB account to shop, track orders and save your wishlist.',
  alternates: { canonical: '/register' },
};

export default function Page() {
  return (
    <Suspense fallback={<AuthFormSkeleton />}>
      <RegisterView />
    </Suspense>
  );
}
