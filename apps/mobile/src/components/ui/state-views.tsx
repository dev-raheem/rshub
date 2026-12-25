import { StyleSheet, View } from 'react-native';

import { ApiError, errorMessage } from '@/lib/api';
import { colors, radii, spacing } from '@/lib/theme';

import { Button } from './button';
import { Icon, type IconName } from './icon';
import { Text } from './text';

export function EmptyState({
  icon = 'box',
  title,
  message,
  actionLabel,
  onAction,
}: {
  icon?: IconName;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.wrap}>
      <View style={styles.circle}>
        <Icon name={icon} size={34} color={colors.primary} />
      </View>
      <Text variant="h2" center accessibilityRole="header">
        {title}
      </Text>
      {message ? (
        <Text variant="body" color={colors.textMuted} center style={styles.msg}>
          {message}
        </Text>
      ) : null}
      {actionLabel && onAction ? <Button title={actionLabel} onPress={onAction} style={{ marginTop: spacing.lg }} /> : null}
    </View>
  );
}

export function ErrorState({ error, onRetry, compact }: { error: unknown; onRetry?: () => void; compact?: boolean }) {
  const offline = error instanceof ApiError && error.isNetwork;
  return (
    <View style={[styles.wrap, compact && { paddingVertical: spacing.xl }]} accessibilityLiveRegion="polite">
      <View style={[styles.circle, { backgroundColor: offline ? colors.gray[100] : colors.dangerLight }]}>
        <Icon name={offline ? 'offline' : 'alert'} size={30} color={offline ? colors.gray[600] : colors.danger} />
      </View>
      <Text variant="h3" center>
        {offline ? "You're offline" : 'Something went wrong'}
      </Text>
      <Text variant="body" color={colors.textMuted} center style={styles.msg}>
        {errorMessage(error)}
      </Text>
      {onRetry ? (
        <Button title="Try again" icon="refresh" variant="secondary" onPress={onRetry} style={{ marginTop: spacing.lg }} />
      ) : null}
    </View>
  );
}

export function InlineError({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <View style={styles.inline} accessibilityLiveRegion="assertive" accessibilityRole="alert">
      <Icon name="alert" size={16} color={colors.danger} />
      <Text variant="small" color={colors.danger} style={{ flex: 1 }}>
        {message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', padding: spacing.xxl, paddingVertical: spacing.huge },
  circle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  msg: { marginTop: spacing.sm, maxWidth: 320 },
  inline: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
    backgroundColor: colors.dangerLight,
    padding: spacing.md,
    borderRadius: radii.md,
    marginBottom: spacing.md,
  },
});
