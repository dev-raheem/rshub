import { formatINR, type OrderStatus, type OrderSummary, type Paginated } from '@rshub/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { AuthGate } from '@/components/auth-gate';
import { OrderStatusBadge } from '@/components/status-badge';
import { Icon } from '@/components/ui/icon';
import { Card, Chip } from '@/components/ui/misc';
import { ListSkeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { api } from '@/lib/api';
import { mediaUrl } from '@/lib/config';
import { formatDate } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { colors, radii, spacing } from '@/lib/theme';

const FILTERS: { label: string; status?: OrderStatus }[] = [
  { label: 'All' },
  { label: 'Pending payment', status: 'PENDING_PAYMENT' },
  { label: 'Confirmed', status: 'CONFIRMED' },
  { label: 'Shipped', status: 'SHIPPED' },
  { label: 'Delivered', status: 'DELIVERED' },
  { label: 'Cancelled', status: 'CANCELLED' },
];

export default function OrdersScreen() {
  return (
    <AuthGate message="Sign in to see and track your orders.">
      <Orders />
    </AuthGate>
  );
}

function Orders() {
  const [status, setStatus] = useState<OrderStatus | undefined>();
  const q = useInfiniteQuery({
    queryKey: qk.orders(status),
    initialPageParam: 1,
    queryFn: ({ pageParam }) => api.get<Paginated<OrderSummary>>('/orders', { page: pageParam, pageSize: 15, status }),
    getNextPageParam: (l) => (l.page < l.totalPages ? l.page + 1 : undefined),
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <FlatList
      style={{ backgroundColor: colors.bg }}
      data={items}
      keyExtractor={(o) => o.id}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.huge }}
      ListHeaderComponent={
        <FlatList
          horizontal
          data={FILTERS}
          keyExtractor={(f) => f.label}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: spacing.sm }}
          renderItem={({ item }) => <Chip label={item.label} selected={status === item.status} onPress={() => setStatus(item.status)} />}
        />
      }
      refreshControl={<RefreshControl refreshing={q.isRefetching && !q.isFetchingNextPage} onRefresh={() => void q.refetch()} tintColor={colors.primary} />}
      onEndReachedThreshold={0.5}
      onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && void q.fetchNextPage()}
      renderItem={({ item }) => <OrderRow order={item} />}
      ListEmptyComponent={
        q.isLoading ? (
          <ListSkeleton />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : (
          <EmptyState icon="box" title="No orders yet" message={status ? 'No orders with this status.' : 'Your orders will show up here.'} actionLabel="Start shopping" onAction={() => router.replace('/')} />
        )
      }
      ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={colors.primary} /> : undefined}
    />
  );
}

function OrderRow({ order }: { order: OrderSummary }) {
  const first = order.previewItems[0];
  return (
    <Pressable onPress={() => router.push(`/account/orders/${order.id}`)} accessibilityRole="button" accessibilityLabel={`Order ${order.orderNumber}`}>
      <Card padded={false} style={{ padding: spacing.md }}>
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <Image source={mediaUrl(first?.imageUrl)} style={styles.img} contentFit="cover" />
          <View style={{ flex: 1, gap: 3 }}>
            <OrderStatusBadge status={order.status} />
            <Text variant="bodyMedium" numberOfLines={2}>
              {first?.title}
              {order.itemCount > 1 ? ` + ${order.itemCount - 1} more` : ''}
            </Text>
            <Text variant="small" color={colors.textMuted}>
              {order.orderNumber} · {formatDate(order.placedAt)}
            </Text>
            <Text variant="bodyStrong">{formatINR(order.totalPaise)}</Text>
          </View>
          <Icon name="chevronRight" size={16} color={colors.textSubtle} />
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  img: { width: 72, height: 72, borderRadius: radii.sm, backgroundColor: colors.gray[100] },
});
