import { StyleSheet, View, type ViewStyle } from 'react-native';

import { colors, radii, spacing } from '@/lib/theme';

import { Text } from './text';

type Tone = 'primary' | 'accent' | 'success' | 'warning' | 'danger' | 'neutral' | 'navy';
const tones: Record<Tone, { bg: string; fg: string }> = {
  primary: { bg: colors.primaryLight, fg: colors.primary },
  accent: { bg: colors.accentLight, fg: colors.accentDark },
  success: { bg: colors.successLight, fg: colors.success },
  warning: { bg: colors.warningLight, fg: '#B7791F' },
  danger: { bg: colors.dangerLight, fg: colors.danger },
  neutral: { bg: colors.gray[100], fg: colors.gray[700] },
  navy: { bg: colors.navy, fg: colors.white },
};

export function Badge({ label, tone = 'primary', style }: { label: string; tone?: Tone; style?: ViewStyle }) {
  const t = tones[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }, style]} accessibilityRole="text">
      <Text variant="tiny" color={t.fg} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignSelf: 'flex-start', paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radii.xs },
});
