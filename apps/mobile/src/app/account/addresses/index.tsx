import type { Address } from '@rshub/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Alert, FlatList, RefreshControl, View } from 'react-native';

import { formatAddress } from '@/components/address-form';
import { AuthGate } from '@/components/auth-gate';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/misc';
import { Screen } from '@/components/ui/screen';
import { ListSkeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { api, errorMessage } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { colors, spacing } from '@/lib/theme';

export default function AddressesScreen() {
  return (
    <AuthGate message="Sign in to manage your addresses.">
      <Addresses />
    </AuthGate>
  );
}

function Addresses() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: qk.addresses, queryFn: () => api.get<Address[]>('/me/addresses') });
  const refresh = () => void qc.invalidateQueries({ queryKey: qk.addresses });
  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/me/addresses/${id}`),
    onSuccess: refresh,
    onError: (e) => Alert.alert('Could not delete', errorMessage(e)),
  });
  const makeDefault = useMutation({
    mutationFn: (id: string) => api.post(`/me/addresses/${id}/default`),
    onSuccess: refresh,
    onError: (e) => Alert.alert('Could not update', errorMessage(e)),
  });

  return (
    <Screen padded={false} footer={<Button title="Add a new address" icon="plus" size="lg" onPress={() => router.push('/account/addresses/edit')} fullWidth />}>
      <FlatList
        data={q.data ?? []}
        keyExtractor={(a) => a.id}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.primary} />}
        renderItem={({ item }) => (
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: 4 }}>
              <Text variant="bodyStrong">{item.name}</Text>
              <Badge label={item.type} tone="neutral" />
              {item.isDefault ? <Badge label="DEFAULT" tone="success" /> : null}
            </View>
            <Text variant="body" color={colors.gray[700]}>
              {formatAddress(item)}
            </Text>
            <Text variant="small" color={colors.textMuted}>
              {item.phone}
            </Text>
            <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md, flexWrap: 'wrap' }}>
              <Button title="Edit" size="sm" variant="outline" icon="edit" onPress={() => router.push(`/account/addresses/edit?id=${item.id}`)} />
              {!item.isDefault ? <Button title="Set as default" size="sm" variant="secondary" loading={makeDefault.isPending && makeDefault.variables === item.id} onPress={() => makeDefault.mutate(item.id)} /> : null}
              <Button
                title="Delete"
                size="sm"
                variant="danger"
                icon="trash"
                loading={remove.isPending && remove.variables === item.id}
                onPress={() =>
                  Alert.alert('Delete address?', formatAddress(item), [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Delete', style: 'destructive', onPress: () => remove.mutate(item.id) },
                  ])
                }
              />
            </View>
          </Card>
        )}
        ListEmptyComponent={
          q.isLoading ? <ListSkeleton rows={3} /> : q.isError ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : <EmptyState icon="location" title="No saved addresses" message="Add an address for faster checkout." />
        }
      />
    </Screen>
  );
}
