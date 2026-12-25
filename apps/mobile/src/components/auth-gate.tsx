import { router, usePathname } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useAuth } from '@/providers/auth';
import { colors } from '@/lib/theme';

import { ListSkeleton } from './ui/skeleton';
import { EmptyState } from './ui/state-views';

/** Renders children only for signed-in users; otherwise a sign-in prompt that returns here afterwards. */
export function AuthGate({ children, message }: { children: ReactNode; message?: string }) {
  const { status } = useAuth();
  const pathname = usePathname();
  if (status === 'loading') return <ListSkeleton />;
  if (status !== 'authenticated') {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center' }}>
        <EmptyState
          icon="lock"
          title="Sign in to continue"
          message={message ?? 'Sign in to your RSHUB account to see this page.'}
          actionLabel="Sign in"
          onAction={() => router.push(`/login?redirect=${encodeURIComponent(pathname)}`)}
        />
      </View>
    );
  }
  return <>{children}</>;
}
