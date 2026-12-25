import { router, Stack } from 'expo-router';

import { Screen } from '@/components/ui/screen';
import { EmptyState } from '@/components/ui/state-views';

export default function NotFoundScreen() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Not found' }} />
      <EmptyState icon="search" title="Page not found" message="This link doesn't open anything in the app." actionLabel="Go to home" onAction={() => router.replace('/')} />
    </Screen>
  );
}
