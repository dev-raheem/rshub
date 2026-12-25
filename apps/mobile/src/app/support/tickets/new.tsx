import { type OrderSummary, type Paginated, supportTicketSchema } from '@rshub/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { AuthGate } from '@/components/auth-gate';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Chip } from '@/components/ui/misc';
import { Screen } from '@/components/ui/screen';
import { InlineError } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { api, ApiError, errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { qk } from '@/lib/query-keys';
import type { SupportTicketDetail } from '@/lib/support-types';
import { colors, fonts, radii, spacing } from '@/lib/theme';

export default function NewTicketScreen() {
  return (
    <AuthGate>
      <NewTicket />
    </AuthGate>
  );
}

function NewTicket() {
  const params = useLocalSearchParams<{ orderId?: string; orderNumber?: string }>();
  const qc = useQueryClient();
  const [subject, setSubject] = useState(params.orderNumber ? `Help with order ${params.orderNumber}` : '');
  const [message, setMessage] = useState('');
  const [orderId, setOrderId] = useState<string | undefined>(params.orderId);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const orders = useQuery({ queryKey: [...qk.orders(), 'recent'], queryFn: () => api.get<Paginated<OrderSummary>>('/orders', { pageSize: 5 }) });

  const submit = async () => {
    const parsed = supportTicketSchema.safeParse({ subject, message, orderId });
    if (!parsed.success) {
      const e: Record<string, string> = {};
      for (const i of parsed.error.issues) e[String(i.path[0])] ??= i.message;
      setErrors(e);
      return;
    }
    setErrors({});
    setFormError(null);
    setBusy(true);
    try {
      const t = await api.post<SupportTicketDetail>('/support/tickets', parsed.data);
      haptic.success();
      void qc.invalidateQueries({ queryKey: qk.tickets });
      router.replace(`/support/tickets/${t.id}`);
    } catch (e) {
      haptic.error();
      if (e instanceof ApiError) setErrors(e.fieldErrors);
      setFormError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll keyboard footer={<Button title="Submit ticket" size="lg" loading={busy} onPress={submit} fullWidth />}>
      <InlineError message={formError} />
      <Input label="Subject" value={subject} onChangeText={setSubject} maxLength={150} error={errors.subject} />
      {orders.data?.items.length ? (
        <View style={{ marginBottom: spacing.lg }}>
          <Text variant="smallStrong" color={colors.gray[700]} style={{ marginBottom: 6 }}>
            Related order (optional)
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {orders.data.items.map((o) => (
              <Chip key={o.id} label={o.orderNumber} selected={orderId === o.id} onPress={() => setOrderId(orderId === o.id ? undefined : o.id)} />
            ))}
          </View>
        </View>
      ) : null}
      <Text variant="smallStrong" color={colors.gray[700]} style={{ marginBottom: 6 }}>
        How can we help?
      </Text>
      <TextInput
        value={message}
        onChangeText={setMessage}
        placeholder="Describe the issue in detail"
        placeholderTextColor={colors.textSubtle}
        multiline
        maxLength={4000}
        style={[styles.textarea, errors.message && { borderColor: colors.danger }]}
        accessibilityLabel="Message"
      />
      {errors.message ? (
        <Text variant="small" color={colors.danger} style={{ marginTop: 4 }}>
          {errors.message}
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  textarea: { minHeight: 160, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, padding: spacing.md, fontFamily: fonts.regular, fontSize: 14, color: colors.text, backgroundColor: colors.white, textAlignVertical: 'top' },
});
