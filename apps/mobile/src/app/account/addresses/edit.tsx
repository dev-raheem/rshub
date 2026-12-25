import type { Address } from '@rshub/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';

import { AddressForm } from '@/components/address-form';
import { AuthGate } from '@/components/auth-gate';
import { Screen } from '@/components/ui/screen';
import { ListSkeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { useAuth } from '@/providers/auth';

export default function EditAddressScreen() {
  return (
    <AuthGate>
      <Edit />
    </AuthGate>
  );
}

function Edit() {
  const { id } = useLocalSearchParams<{ id?: string; from?: string }>();
  const { user } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: qk.addresses, queryFn: () => api.get<Address[]>('/me/addresses'), enabled: !!id });
  const address = id ? q.data?.find((a) => a.id === id) : null;
  if (id && q.isLoading) return <ListSkeleton rows={4} />;
  return (
    <Screen scroll keyboard>
      <Stack.Screen options={{ title: id ? 'Edit address' : 'Add address' }} />
      <AddressForm
        address={address}
        defaults={{ name: user?.name, phone: user?.phone }}
        onSaved={() => {
          void qc.invalidateQueries({ queryKey: qk.addresses });
          void qc.invalidateQueries({ queryKey: ['checkout'] });
          router.back();
        }}
      />
    </Screen>
  );
}
