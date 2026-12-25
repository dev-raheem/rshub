import { type OrderStatus, STATUS_LABELS, type TrackingEventView, TRACKING_STEPS, trackingStepIndex } from '@rshub/shared';
import { StyleSheet, View } from 'react-native';

import { formatDate } from '@/lib/format';
import { colors, spacing } from '@/lib/theme';

import { Icon } from './ui/icon';
import { Text } from './ui/text';

export function TrackingTimeline({ status, events }: { status: OrderStatus; events: TrackingEventView[] }) {
  const current = trackingStepIndex(status);
  if (status === 'CANCELLED' || status === 'PAYMENT_FAILED' || status === 'PENDING_PAYMENT') {
    return (
      <View style={styles.special}>
        <Icon name={status === 'PENDING_PAYMENT' ? 'clock' : 'cancel'} size={18} color={status === 'PENDING_PAYMENT' ? '#B7791F' : colors.danger} />
        <Text variant="bodyStrong">{STATUS_LABELS[status]}</Text>
      </View>
    );
  }
  const eventFor = (s: OrderStatus) => [...events].reverse().find((e) => e.status === s);
  return (
    <View accessibilityLabel={`Tracking: ${STATUS_LABELS[status]}`}>
      {TRACKING_STEPS.map((step, i) => {
        const done = i <= current;
        const ev = eventFor(step);
        const last = i === TRACKING_STEPS.length - 1;
        return (
          <View key={step} style={styles.step}>
            <View style={styles.rail}>
              <View style={[styles.dot, done && styles.dotDone]}>{done ? <Icon name="check" size={11} color={colors.white} /> : null}</View>
              {!last ? <View style={[styles.line, i < current && styles.lineDone]} /> : null}
            </View>
            <View style={{ flex: 1, paddingBottom: last ? 0 : spacing.lg }}>
              <Text variant={done ? 'bodyStrong' : 'body'} color={done ? colors.text : colors.textSubtle}>
                {STATUS_LABELS[step]}
              </Text>
              {ev ? (
                <Text variant="small" color={colors.textMuted}>
                  {ev.description}
                  {ev.location ? ` · ${ev.location}` : ''} · {formatDate(ev.occurredAt, true)}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
      {status !== 'DELIVERED' && current === TRACKING_STEPS.length - 1 ? (
        <Text variant="smallStrong" color="#B7791F" style={{ marginTop: spacing.sm }}>
          {STATUS_LABELS[status]}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  special: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  step: { flexDirection: 'row', gap: spacing.md },
  rail: { alignItems: 'center', width: 20 },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.gray[300], backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: colors.success, borderColor: colors.success },
  line: { flex: 1, width: 2, backgroundColor: colors.gray[200], marginVertical: 2 },
  lineDone: { backgroundColor: colors.success },
});
