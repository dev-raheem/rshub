import { formatINR, type Paginated, RETURN_REASON_LABELS, type ReturnRequestView } from '@rshub/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Alert, FlatList, RefreshControl, StyleSheet, View } from 'react-native';

import { AuthGate } from '@/components/auth-gate';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/misc';
import { ListSkeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { api, errorMessage } from '@/lib/api';
import { mediaUrl } from '@/lib/config';
import { formatDate } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { colors, radii, spacing } from '@/lib/theme';

const TONE: Record<string, 'warning' | 'primary' | 'success' | 'danger' | 'neutral'> = {
  REQUESTED: 'warning',
  APPROVED: 'primary',
  PICKED_UP: 'primary',
  RECEIVED: 'primary',
  REFUND_INITIATED: 'primary',
  REFUNDED: 'success',
  REJECTED: 'danger',
  CANCELLED: 'neutral',
};

export default function ReturnsScreen() {
  return (
    <AuthGate message="Sign in to see your returns.">
      <Returns />
    </AuthGate>
  );
}

function Returns() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: qk.returns, queryFn: () => api.get<Paginated<ReturnRequestView>>('/returns', { pageSize: 50 }) });
  const cancel = useMutation({
    mutationFn: (id: string) => api.post(`/returns/${id}/cancel`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.returns }),
    onError: (e) => Alert.alert('Could not withdraw', errorMessage(e)),
  });

  return (
    <FlatList
      style={{ backgroundColor: colors.bg }}
      data={q.data?.items ?? []}
      keyExtractor={(r) => r.id}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.primary} />}
      renderItem={({ item }) => (
        <Card padded={false} style={{ padding: spacing.md }}>
          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            <Image source={mediaUrl(item.imageUrl)} style={styles.img} contentFit="cover" />
            <View style={{ flex: 1, gap: 3 }}>
              <Badge label={item.status.replace(/_/g, ' ')} tone={TONE[item.status] ?? 'neutral'} />
              <Text variant="bodyMedium" numberOfLines={2}>
                {item.productTitle}
              </Text>
              <Text variant="small" color={colors.textMuted}>
                {RETURN_REASON_LABELS[item.reason]} · Qty {item.quantity}
              </Text>
              <Text variant="small" color={colors.textMuted}>
                Order {item.orderNumber} · {formatDate(item.createdAt)}
              </Text>
              <Text variant="smallStrong">Refund: {formatINR(item.refundAmountPaise)}</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }}>
            <Button title="View order" size="sm" variant="outline" onPress={() => router.push(`/account/orders/${item.orderId}`)} />
            {item.status === 'REQUESTED' ? (
              <Button
                title="Withdraw request"
                size="sm"
                variant="danger"
                loading={cancel.isPending && cancel.variables === item.id}
                onPress={() =>
                  Alert.alert('Withdraw return request?', 'The item will be marked as delivered again.', [
                    { text: 'Keep request', style: 'cancel' },
                    { text: 'Withdraw', style: 'destructive', onPress: () => cancel.mutate(item.id) },
                  ])
                }
              />
            ) : null}
          </View>
        </Card>
      )}
      ListEmptyComponent={
        q.isLoading ? (
          <ListSkeleton />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : (
          <EmptyState icon="returns" title="No returns" message="Return requests for delivered items will appear here. Start a return from the order details page." />
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  img: { width: 64, height: 64, borderRadius: radii.sm, backgroundColor: colors.gray[100] },
});
