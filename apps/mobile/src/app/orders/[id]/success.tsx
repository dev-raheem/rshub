import { formatINR, type OrderDetail, STATUS_LABELS } from '@rshub/shared';
import { useQuery } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';

import { AuthGate } from '@/components/auth-gate';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Card } from '@/components/ui/misc';
import { Screen } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { colors, spacing } from '@/lib/theme';

export default function OrderSuccessScreen() {
  return (
    <AuthGate>
      <Success />
    </AuthGate>
  );
}

function Success() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery({ queryKey: qk.order(id), queryFn: () => api.get<OrderDetail>(`/orders/${id}`) });
  const o = q.data;

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      router.replace('/');
      return true;
    });
    return () => sub.remove();
  }, []);

  const confirmed = o && o.status !== 'PENDING_PAYMENT' && o.status !== 'PAYMENT_FAILED';

  return (
    <Screen scroll padded={false}>
      <LinearGradient colors={[colors.navy, colors.primaryDark]} style={styles.hero}>
        <View style={styles.check}>
          <Icon name="checkCircle" size={56} color={colors.success} />
        </View>
        <Text variant="display" color={colors.white} center accessibilityRole="header">
          {confirmed || !o ? 'Order placed!' : 'Order received'}
        </Text>
        <Text variant="body" color={colors.gray[300]} center style={{ marginTop: spacing.sm }}>
          {o?.paymentMethod === 'COD'
            ? 'Thank you for shopping with RSHUB. Please keep the amount ready at delivery.'
            : 'Thank you for shopping with RSHUB. Your payment has been confirmed.'}
        </Text>
      </LinearGradient>
      <View style={{ padding: spacing.lg, gap: spacing.md }}>
        <Card>
          {!o ? (
            <View style={{ gap: spacing.sm }}>
              <Skeleton height={16} width="60%" />
              <Skeleton height={14} width="40%" />
            </View>
          ) : (
            <View style={{ gap: spacing.sm }}>
              <Row label="Order number" value={o.orderNumber} />
              <Row label="Status" value={STATUS_LABELS[o.status]} />
              <Row label="Payment" value={o.paymentMethod === 'COD' ? 'Cash on Delivery' : 'Paid online'} />
              <Row label="Total" value={formatINR(o.summary.totalPaise)} strong />
              <Row label="Deliver to" value={`${o.shippingAddress.name}, ${o.shippingAddress.city} ${o.shippingAddress.pincode}`} />
            </View>
          )}
        </Card>
        <Button title="Track order" size="lg" icon="truck" onPress={() => router.replace(`/account/orders/${id}`)} />
        <Button title="Continue shopping" variant="outline" size="lg" onPress={() => router.replace('/')} />
      </View>
    </Screen>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}>
      <Text variant="body" color={colors.textMuted}>
        {label}
      </Text>
      <Text variant={strong ? 'bodyStrong' : 'bodyMedium'} style={{ flexShrink: 1, textAlign: 'right' }}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingHorizontal: spacing.xxl, paddingTop: spacing.xxxl, paddingBottom: spacing.xxxl },
  check: { width: 92, height: 92, borderRadius: 46, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.lg },
});
