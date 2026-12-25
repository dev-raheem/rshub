import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AuthGate } from '@/components/auth-gate';
import { Badge } from '@/components/ui/badge';
import { Icon } from '@/components/ui/icon';
import { ListSkeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { api, errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { qk } from '@/lib/query-keys';
import type { SupportTicketDetail } from '@/lib/support-types';
import { colors, fonts, radii, spacing } from '@/lib/theme';

const TONE = { OPEN: 'warning', IN_PROGRESS: 'primary', RESOLVED: 'success', CLOSED: 'neutral' } as const;

export default function TicketScreen() {
  return (
    <AuthGate>
      <Ticket />
    </AuthGate>
  );
}

function Ticket() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: qk.ticket(id), queryFn: () => api.get<SupportTicketDetail>(`/support/tickets/${encodeURIComponent(id)}`), refetchInterval: 30_000 });
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const reply = useMutation({
    mutationFn: (text: string) => api.post(`/support/tickets/${id}/messages`, { body: text }),
    onSuccess: () => {
      haptic.success();
      setBody('');
      void qc.invalidateQueries({ queryKey: qk.ticket(id) });
      void qc.invalidateQueries({ queryKey: qk.tickets });
    },
    onError: (e) => setError(errorMessage(e)),
  });

  if (q.isLoading) return <ListSkeleton />;
  if (q.isError || !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const t = q.data;
  const closed = t.status === 'CLOSED';

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: t.subject }} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0}>
        <FlatList
          data={t.messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.primary} />}
          ListHeaderComponent={
            <View style={styles.head}>
              <Badge label={t.status.replace('_', ' ')} tone={TONE[t.status]} />
              {t.order ? (
                <Pressable onPress={() => router.push(`/account/orders/${t.order!.id}`)} accessibilityRole="link">
                  <Text variant="smallStrong" color={colors.primary}>
                    Order {t.order.orderNumber}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          }
          renderItem={({ item }) => (
            <View style={[styles.msg, item.isStaff ? styles.staff : styles.mine]}>
              <Text variant="smallStrong" color={item.isStaff ? colors.primary : colors.gray[700]}>
                {item.isStaff ? item.authorName : 'You'}
              </Text>
              <Text variant="body" style={{ marginTop: 2 }}>
                {item.body}
              </Text>
              <Text variant="tiny" color={colors.textSubtle} style={{ marginTop: 4 }}>
                {formatDate(item.createdAt, true)}
              </Text>
            </View>
          )}
        />
        {error ? (
          <Text variant="small" color={colors.danger} style={{ paddingHorizontal: spacing.lg }}>
            {error}
          </Text>
        ) : null}
        {closed ? (
          <Text variant="small" color={colors.textMuted} center style={{ padding: spacing.lg }}>
            This ticket is closed. Raise a new ticket if you still need help.
          </Text>
        ) : (
          <View style={styles.composer}>
            <TextInput
              value={body}
              onChangeText={setBody}
              placeholder={t.status === 'RESOLVED' ? 'Reply to reopen this ticket' : 'Write a reply'}
              placeholderTextColor={colors.textSubtle}
              multiline
              maxLength={4000}
              style={styles.input}
              accessibilityLabel="Reply"
            />
            <Pressable
              onPress={() => {
                setError(null);
                if (body.trim()) reply.mutate(body.trim());
              }}
              disabled={!body.trim() || reply.isPending}
              style={[styles.send, (!body.trim() || reply.isPending) && { opacity: 0.4 }]}
              accessibilityRole="button"
              accessibilityLabel="Send reply">
              <Icon name="send" size={18} color={colors.white} />
            </Pressable>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm },
  msg: { maxWidth: '88%', padding: spacing.md, borderRadius: radii.lg },
  staff: { alignSelf: 'flex-start', backgroundColor: colors.white, borderBottomLeftRadius: radii.xs },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.primaryLight, borderBottomRightRadius: radii.xs },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, padding: spacing.md, backgroundColor: colors.white, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  input: { flex: 1, maxHeight: 120, minHeight: 44, backgroundColor: colors.gray[100], borderRadius: radii.lg, paddingHorizontal: spacing.md, paddingTop: 12, paddingBottom: 12, fontFamily: fonts.regular, fontSize: 15, color: colors.text },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});
