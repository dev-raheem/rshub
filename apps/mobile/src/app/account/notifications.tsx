import type { NotificationView, Paginated } from '@rshub/shared';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { AuthGate } from '@/components/auth-gate';
import { Icon } from '@/components/ui/icon';
import { ListSkeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { toAppHref } from '@/lib/links';
import { qk } from '@/lib/query-keys';
import { colors, spacing } from '@/lib/theme';

export default function NotificationsScreen() {
  return (
    <AuthGate message="Sign in to see order updates and messages.">
      <Notifications />
    </AuthGate>
  );
}

function Notifications() {
  const qc = useQueryClient();
  const q = useInfiniteQuery({
    queryKey: qk.notifications,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => api.get<Paginated<NotificationView>>('/notifications', { page: pageParam, pageSize: 20 }),
    getNextPageParam: (l) => (l.page < l.totalPages ? l.page + 1 : undefined),
  });
  const markRead = useMutation({
    mutationFn: (id: string) => api.post(`/notifications/${id}/read`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.notifications }),
  });
  const readAll = useMutation({
    mutationFn: () => api.post('/notifications/read-all'),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.notifications }),
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const hasUnread = items.some((n) => !n.readAt);

  const open = (n: NotificationView) => {
    if (!n.readAt) markRead.mutate(n.id);
    const data = n.data ?? {};
    const href =
      (typeof data.url === 'string' ? toAppHref(data.url) : null) ?? (typeof data.orderId === 'string' ? `/account/orders/${data.orderId}` : null);
    if (href) router.push(href);
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () =>
            hasUnread ? (
              <Pressable onPress={() => readAll.mutate()} accessibilityRole="button" hitSlop={8}>
                <Text variant="smallStrong" color={colors.primary}>
                  Mark all read
                </Text>
              </Pressable>
            ) : null,
        }}
      />
      <FlatList
        style={{ backgroundColor: colors.bg }}
        data={items}
        keyExtractor={(n) => n.id}
        refreshControl={<RefreshControl refreshing={q.isRefetching && !q.isFetchingNextPage} onRefresh={() => void q.refetch()} tintColor={colors.primary} />}
        onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && void q.fetchNextPage()}
        onEndReachedThreshold={0.5}
        renderItem={({ item }) => (
          <Pressable onPress={() => open(item)} style={[styles.row, !item.readAt && styles.unread]} accessibilityRole="button" accessibilityLabel={`${item.readAt ? '' : 'Unread. '}${item.title}. ${item.body}`}>
            <View style={styles.icon}>
              <Icon name={item.type.includes('ORDER') ? 'box' : item.type.includes('PROMO') ? 'tag' : 'bell'} size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant={item.readAt ? 'bodyMedium' : 'bodyStrong'}>{item.title}</Text>
              <Text variant="small" color={colors.gray[600]}>
                {item.body}
              </Text>
              <Text variant="tiny" color={colors.textSubtle} style={{ marginTop: 2 }}>
                {timeAgo(item.createdAt)}
              </Text>
            </View>
            {!item.readAt ? <View style={styles.dot} /> : null}
          </Pressable>
        )}
        ListEmptyComponent={
          q.isLoading ? <ListSkeleton /> : q.isError ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : <EmptyState icon="bell" title="No notifications yet" message="Order updates, offers and support replies will show up here." />
        }
        ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={{ margin: spacing.lg }} /> : undefined}
      />
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md, padding: spacing.lg, backgroundColor: colors.white, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  unread: { backgroundColor: '#F5F8FF' },
  icon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent, marginTop: 6 },
});
