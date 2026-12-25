import type { Paginated } from '@rshub/shared';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { AuthGate } from '@/components/auth-gate';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Card } from '@/components/ui/misc';
import { ListSkeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import type { SupportTicketSummary } from '@/lib/support-types';
import { colors, radii, spacing } from '@/lib/theme';

const TICKET_TONE = { OPEN: 'warning', IN_PROGRESS: 'primary', RESOLVED: 'success', CLOSED: 'neutral' } as const;

export default function SupportScreen() {
  return (
    <AuthGate message="Sign in to get help with your orders.">
      <Support />
    </AuthGate>
  );
}

function Support() {
  const q = useQuery({ queryKey: qk.tickets, queryFn: () => api.get<Paginated<SupportTicketSummary>>('/support/tickets', { pageSize: 50 }) });
  return (
    <FlatList
      style={{ backgroundColor: colors.bg }}
      data={q.data?.items ?? []}
      keyExtractor={(t) => t.id}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.huge }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.primary} />}
      ListHeaderComponent={
        <View style={{ gap: spacing.md, marginBottom: spacing.sm }}>
          <Pressable onPress={() => router.push('/support/chat')} style={styles.ai} accessibilityRole="button">
            <View style={styles.aiIcon}>
              <Icon name="sparkles" size={22} color={colors.white} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="h3" color={colors.white}>
                Chat with our assistant
              </Text>
              <Text variant="small" color={colors.gray[300]}>
                Instant help with orders, delivery, returns and refunds
              </Text>
            </View>
            <Icon name="chevronRight" size={18} color={colors.white} />
          </Pressable>
          <Button title="Raise a new ticket" icon="plus" variant="secondary" onPress={() => router.push('/support/tickets/new')} />
          <Text variant="h3" style={{ marginTop: spacing.sm }}>
            Your tickets
          </Text>
        </View>
      }
      renderItem={({ item }) => (
        <Pressable onPress={() => router.push(`/support/tickets/${item.id}`)} accessibilityRole="button" accessibilityLabel={`Ticket ${item.subject}, ${item.status}`}>
          <Card>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
              <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
                {item.subject}
              </Text>
              <Badge label={item.status.replace('_', ' ')} tone={TICKET_TONE[item.status]} />
            </View>
            {item.lastMessage ? (
              <Text variant="small" color={colors.textMuted} numberOfLines={2} style={{ marginTop: 4 }}>
                {item.lastMessage.isStaff ? 'RSHUB Support: ' : 'You: '}
                {item.lastMessage.body}
              </Text>
            ) : null}
            <Text variant="tiny" color={colors.textSubtle} style={{ marginTop: spacing.sm }}>
              {item.order ? `Order ${item.order.orderNumber} · ` : ''}Updated {timeAgo(item.updatedAt)}
            </Text>
          </Card>
        </Pressable>
      )}
      ListEmptyComponent={
        q.isLoading ? <ListSkeleton rows={3} /> : q.isError ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : <EmptyState icon="chat" title="No tickets yet" message="Raise a ticket and our team will get back to you." />
      }
    />
  );
}

const styles = StyleSheet.create({
  ai: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.navy, borderRadius: radii.lg, padding: spacing.lg },
  aiIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});
