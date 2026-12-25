import { cancelOrderSchema, formatINR, type OrderDetail, type OrderItemView, STATUS_LABELS } from '@rshub/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { formatAddress } from '@/components/address-form';
import { AuthGate } from '@/components/auth-gate';
import { OrderStatusBadge } from '@/components/status-badge';
import { TrackingTimeline } from '@/components/tracking-timeline';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, Divider, Sheet } from '@/components/ui/misc';
import { Screen } from '@/components/ui/screen';
import { ListSkeleton } from '@/components/ui/skeleton';
import { ErrorState, InlineError } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { api, errorMessage } from '@/lib/api';
import { mediaUrl } from '@/lib/config';
import { formatDate } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { qk } from '@/lib/query-keys';
import { colors, fonts, radii, spacing } from '@/lib/theme';

const CANCEL_REASONS = ['Ordered by mistake', 'Found a better price elsewhere', 'Delivery is taking too long', 'Want to change address or payment', 'Other'];

export default function OrderDetailScreen() {
  return (
    <AuthGate message="Sign in to see your order.">
      <Detail />
    </AuthGate>
  );
}

function Detail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: qk.order(id), queryFn: () => api.get<OrderDetail>(`/orders/${encodeURIComponent(id)}`) });
  const [cancelOpen, setCancelOpen] = useState(false);
  const [now] = useState(Date.now);

  if (q.isLoading) return <ListSkeleton rows={5} />;
  if (q.isError || !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const o = q.data;
  const unpaid = (o.status === 'PENDING_PAYMENT' || o.status === 'PAYMENT_FAILED') && o.paymentMethod === 'RAZORPAY';
  const expired = !!o.expiresAt && new Date(o.expiresAt).getTime() < now;

  return (
    <Screen scroll refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <Stack.Screen options={{ title: o.orderNumber }} />
      <Card>
        <View style={styles.rowBetween}>
          <View>
            <Text variant="small" color={colors.textMuted}>
              Order {o.orderNumber}
            </Text>
            <Text variant="small" color={colors.textMuted}>
              Placed on {formatDate(o.placedAt, true)}
            </Text>
          </View>
          <OrderStatusBadge status={o.status} />
        </View>
        {unpaid ? (
          <View style={styles.payBox}>
            <Text variant="bodyStrong">{expired ? 'Payment window expired' : 'Payment pending'}</Text>
            <Text variant="small" color={colors.textMuted} style={{ marginBottom: spacing.md }}>
              {expired
                ? 'This order will be cancelled automatically because it was not paid in time.'
                : `Complete payment${o.expiresAt ? ` before ${formatDate(o.expiresAt, true)}` : ''} to confirm your order.`}
            </Text>
            {!expired ? <Button title={`Pay ${formatINR(o.summary.totalPaise)} now`} variant="accent" onPress={() => router.push(`/pay/${o.id}`)} /> : null}
          </View>
        ) : null}
      </Card>

      <Text variant="h3" style={styles.h}>
        Tracking
      </Text>
      {o.shipments.length ? (
        o.shipments.map((s) => (
          <Card key={s.id} style={{ marginBottom: spacing.md }}>
            <View style={[styles.rowBetween, { marginBottom: spacing.md }]}>
              <Text variant="smallStrong" color={colors.textMuted}>
                Package from {s.sellerName}
              </Text>
              {s.expectedDeliveryAt && s.status !== 'DELIVERED' ? <Badge label={`ETA ${formatDate(s.expectedDeliveryAt)}`} tone="primary" /> : null}
            </View>
            <TrackingTimeline status={s.status} events={s.events} />
            {s.courierName || s.awbCode ? (
              <View style={{ marginTop: spacing.md }}>
                <Text variant="small" color={colors.textMuted}>
                  {s.courierName ?? 'Courier'} {s.awbCode ? `· AWB ${s.awbCode}` : ''}
                </Text>
                {s.trackingUrl ? (
                  <Pressable onPress={() => Linking.openURL(s.trackingUrl!)} accessibilityRole="link">
                    <Text variant="smallStrong" color={colors.primary}>
                      Track on courier website
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </Card>
        ))
      ) : (
        <Card>
          <TrackingTimeline status={o.status} events={[]} />
        </Card>
      )}

      <Text variant="h3" style={styles.h}>
        Items
      </Text>
      <Card padded={false}>
        {o.items.map((it, i) => (
          <View key={it.id}>
            {i > 0 ? <Divider /> : null}
            <ItemRow item={it} orderId={o.id} />
          </View>
        ))}
      </Card>

      {o.refunds.length ? (
        <>
          <Text variant="h3" style={styles.h}>
            Refunds
          </Text>
          <Card>
            {o.refunds.map((r) => (
              <View key={r.id} style={[styles.rowBetween, { paddingVertical: 4 }]}>
                <Text variant="body">
                  {formatINR(r.amountPaise)} · {formatDate(r.createdAt)}
                </Text>
                <Badge label={r.status === 'PROCESSED' ? 'Refunded' : r.status === 'FAILED' ? 'Failed' : 'Processing'} tone={r.status === 'PROCESSED' ? 'success' : r.status === 'FAILED' ? 'danger' : 'warning'} />
              </View>
            ))}
          </Card>
        </>
      ) : null}

      <Text variant="h3" style={styles.h}>
        Delivery address
      </Text>
      <Card>
        <Text variant="bodyStrong">{o.shippingAddress.name}</Text>
        <Text variant="body" color={colors.gray[700]}>
          {formatAddress(o.shippingAddress)}
        </Text>
        <Text variant="small" color={colors.textMuted}>
          {o.shippingAddress.phone}
        </Text>
      </Card>

      <Text variant="h3" style={styles.h}>
        Payment summary
      </Text>
      <Card>
        <SumRow label="Items (MRP)" value={formatINR(o.summary.itemsMrpPaise)} />
        {o.summary.productDiscountPaise ? <SumRow label="Discount" value={`− ${formatINR(o.summary.productDiscountPaise)}`} green /> : null}
        {o.summary.couponDiscountPaise ? <SumRow label={`Coupon${o.summary.couponCode ? ` (${o.summary.couponCode})` : ''}`} value={`− ${formatINR(o.summary.couponDiscountPaise)}`} green /> : null}
        <SumRow label="Delivery" value={o.summary.shippingPaise ? formatINR(o.summary.shippingPaise) : 'FREE'} green={!o.summary.shippingPaise} />
        {o.summary.codFeePaise ? <SumRow label="COD fee" value={formatINR(o.summary.codFeePaise)} /> : null}
        <Divider style={{ marginVertical: spacing.sm }} />
        <SumRow label="Total" value={formatINR(o.summary.totalPaise)} bold />
        <Text variant="small" color={colors.textMuted} style={{ marginTop: spacing.xs }}>
          {o.paymentMethod === 'COD' ? 'Cash on Delivery' : 'Online payment (Razorpay)'} · {o.paymentStatus.replace(/_/g, ' ').toLowerCase()}
        </Text>
      </Card>

      <View style={{ gap: spacing.sm, marginTop: spacing.xl }}>
        {o.canCancel ? <Button title="Cancel order" variant="danger" icon="cancel" onPress={() => setCancelOpen(true)} /> : null}
        <Button title="Need help with this order?" variant="outline" icon="help" onPress={() => router.push(`/support/tickets/new?orderId=${o.id}&orderNumber=${o.orderNumber}`)} />
      </View>

      <CancelSheet
        visible={cancelOpen}
        onClose={() => setCancelOpen(false)}
        orderId={o.id}
        onDone={(updated) => {
          qc.setQueryData(qk.order(o.id), updated);
          void qc.invalidateQueries({ queryKey: ['orders'] });
          setCancelOpen(false);
        }}
      />
    </Screen>
  );
}

function ItemRow({ item, orderId }: { item: OrderItemView; orderId: string }) {
  return (
    <View style={{ padding: spacing.md }}>
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <Pressable onPress={() => router.push(`/p/${item.slug}`)} accessibilityRole="link" accessibilityLabel={item.title}>
          <Image source={mediaUrl(item.imageUrl)} style={styles.img} contentFit="cover" />
        </Pressable>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyMedium" numberOfLines={2}>
            {item.title}
          </Text>
          {item.variantTitle ? (
            <Text variant="small" color={colors.textMuted}>
              {item.variantTitle}
            </Text>
          ) : null}
          <Text variant="small" color={colors.textMuted}>
            Qty {item.quantity} · {formatINR(item.lineTotalPaise)}
          </Text>
          <Text variant="smallStrong" color={item.status === 'CANCELLED' ? colors.danger : colors.gray[700]}>
            {STATUS_LABELS[item.status]}
          </Text>
          {item.returnRequest ? (
            <Text variant="small" color="#B7791F">
              Return {item.returnRequest.status.toLowerCase().replace(/_/g, ' ')}
            </Text>
          ) : null}
        </View>
      </View>
      {item.canReturn || item.canReview ? (
        <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }}>
          {item.canReturn ? (
            <Button
              title="Return"
              size="sm"
              variant="outline"
              icon="returns"
              onPress={() => router.push(`/account/return-request?orderId=${orderId}&itemId=${item.id}&title=${encodeURIComponent(item.title)}&qty=${item.quantity}`)}
            />
          ) : null}
          {item.canReview ? (
            <Button
              title="Rate & review"
              size="sm"
              variant="secondary"
              icon="review"
              onPress={() => router.push(`/account/write-review?productId=${item.productId}&title=${encodeURIComponent(item.title)}&image=${encodeURIComponent(item.imageUrl ?? '')}`)}
            />
          ) : null}
        </View>
      ) : null}
      {item.canReturn && item.returnWindowEndsAt ? (
        <Text variant="tiny" color={colors.textMuted} style={{ marginTop: spacing.xs }}>
          Return window closes {formatDate(item.returnWindowEndsAt)}
        </Text>
      ) : null}
    </View>
  );
}

function CancelSheet({ visible, onClose, orderId, onDone }: { visible: boolean; onClose: () => void; orderId: string; onDone: (o: OrderDetail) => void }) {
  const [reason, setReason] = useState<string | null>(null);
  const [other, setOther] = useState('');
  const [error, setError] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: (body: { reason: string }) => api.post<OrderDetail>(`/orders/${orderId}/cancel`, body),
    onSuccess: (o) => {
      haptic.success();
      onDone(o);
    },
    onError: (e) => {
      haptic.error();
      setError(errorMessage(e));
    },
  });
  const submit = () => {
    const text = reason === 'Other' ? other : (reason ?? '');
    const parsed = cancelOrderSchema.safeParse({ reason: text });
    if (!parsed.success) {
      setError(reason === 'Other' ? 'Tell us why you want to cancel (at least 3 characters)' : 'Select a reason');
      return;
    }
    setError(null);
    m.mutate({ reason: parsed.data.reason });
  };
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Cancel order"
      footer={<Button title="Cancel order" variant="danger" loading={m.isPending} onPress={submit} fullWidth />}>
      <Text variant="body" color={colors.textMuted} style={{ marginBottom: spacing.md }}>
        Items that have not shipped yet will be cancelled. Prepaid amounts are refunded to the original payment method.
      </Text>
      <InlineError message={error} />
      {CANCEL_REASONS.map((r) => (
        <Pressable key={r} onPress={() => setReason(r)} style={styles.reason} accessibilityRole="radio" accessibilityState={{ checked: reason === r }}>
          <View style={[styles.radio, reason === r && { borderColor: colors.primary }]}>{reason === r ? <View style={styles.radioDot} /> : null}</View>
          <Text variant="body">{r}</Text>
        </Pressable>
      ))}
      {reason === 'Other' ? (
        <TextInput
          value={other}
          onChangeText={setOther}
          placeholder="Tell us more"
          placeholderTextColor={colors.textSubtle}
          multiline
          maxLength={300}
          style={styles.textarea}
          accessibilityLabel="Cancellation reason"
        />
      ) : null}
    </Sheet>
  );
}

function SumRow({ label, value, green, bold }: { label: string; value: string; green?: boolean; bold?: boolean }) {
  return (
    <View style={[styles.rowBetween, { paddingVertical: 3 }]}>
      <Text variant={bold ? 'bodyStrong' : 'body'} color={colors.gray[700]}>
        {label}
      </Text>
      <Text variant={bold ? 'bodyStrong' : 'bodyMedium'} color={green ? colors.success : colors.text}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
  h: { marginTop: spacing.xl, marginBottom: spacing.sm },
  payBox: { marginTop: spacing.md, backgroundColor: colors.warningLight, borderRadius: radii.md, padding: spacing.md },
  img: { width: 64, height: 64, borderRadius: radii.sm, backgroundColor: colors.gray[100] },
  reason: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.gray[400], alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  textarea: { minHeight: 80, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, padding: spacing.md, fontFamily: fonts.regular, fontSize: 14, color: colors.text, textAlignVertical: 'top' },
});
