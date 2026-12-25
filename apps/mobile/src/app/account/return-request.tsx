import { RETURN_REASON_LABELS, RETURN_REASONS, type ReturnReason, returnRequestSchema, type ReturnRequestView } from '@rshub/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { AuthGate } from '@/components/auth-gate';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/misc';
import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { Screen } from '@/components/ui/screen';
import { EmptyState, InlineError } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { api, errorMessage } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { qk } from '@/lib/query-keys';
import { colors, fonts, radii, spacing } from '@/lib/theme';

export default function ReturnRequestScreen() {
  return (
    <AuthGate>
      <ReturnForm />
    </AuthGate>
  );
}

function ReturnForm() {
  const { orderId, itemId, title, qty } = useLocalSearchParams<{ orderId: string; itemId: string; title?: string; qty?: string }>();
  const qc = useQueryClient();
  const maxQty = Math.max(1, Number(qty) || 1);
  const [reason, setReason] = useState<ReturnReason | null>(null);
  const [comment, setComment] = useState('');
  const [quantity, setQuantity] = useState(maxQty);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<ReturnRequestView | null>(null);

  const submit = async () => {
    const parsed = returnRequestSchema.safeParse({ orderItemId: itemId, reason, comment: comment.trim() || undefined, quantity });
    if (!parsed.success) {
      setError(reason ? (parsed.error.issues[0]?.message ?? 'Check the form') : 'Select a reason for the return');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await api.post<ReturnRequestView>('/returns', parsed.data);
      haptic.success();
      void qc.invalidateQueries({ queryKey: qk.order(orderId) });
      void qc.invalidateQueries({ queryKey: qk.returns });
      setDone(res);
    } catch (e) {
      haptic.error();
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <Screen>
        <EmptyState
          icon="checkCircle"
          title="Return requested"
          message={`We've sent your request to the seller. Estimated refund: ${formatINR(done.refundAmountPaise)}. You'll get updates in Notifications.`}
          actionLabel="Done"
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  return (
    <Screen scroll keyboard footer={<Button title="Submit return request" size="lg" loading={busy} onPress={submit} fullWidth />}>
      {title ? (
        <Card style={{ marginBottom: spacing.lg }}>
          <Text variant="small" color={colors.textMuted}>
            Returning
          </Text>
          <Text variant="bodyStrong">{title}</Text>
        </Card>
      ) : null}
      <InlineError message={error} />
      <Text variant="h3" style={{ marginBottom: spacing.sm }}>
        Why are you returning this?
      </Text>
      {RETURN_REASONS.map((r) => (
        <Pressable
          key={r}
          onPress={() => {
            haptic.select();
            setReason(r);
          }}
          style={[styles.reason, reason === r && styles.reasonOn]}
          accessibilityRole="radio"
          accessibilityState={{ checked: reason === r }}>
          <View style={[styles.radio, reason === r && { borderColor: colors.primary }]}>{reason === r ? <View style={styles.radioDot} /> : null}</View>
          <Text variant="body">{RETURN_REASON_LABELS[r]}</Text>
        </Pressable>
      ))}
      {maxQty > 1 ? (
        <View style={styles.qty}>
          <Text variant="bodyStrong" style={{ flex: 1 }}>
            Quantity to return
          </Text>
          <QuantityStepper value={quantity} max={maxQty} onChange={setQuantity} />
        </View>
      ) : null}
      <Text variant="h3" style={{ marginTop: spacing.lg, marginBottom: spacing.sm }}>
        Additional details (optional)
      </Text>
      <TextInput
        value={comment}
        onChangeText={setComment}
        placeholder="Describe the issue to help the seller process your return faster"
        placeholderTextColor={colors.textSubtle}
        multiline
        maxLength={1000}
        style={styles.textarea}
        accessibilityLabel="Return details"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  reason: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, marginBottom: spacing.sm },
  reasonOn: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.gray[400], alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  qty: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.lg },
  textarea: { minHeight: 100, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, padding: spacing.md, fontFamily: fonts.regular, fontSize: 14, color: colors.text, backgroundColor: colors.white, textAlignVertical: 'top' },
});
