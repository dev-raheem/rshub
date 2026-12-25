import { StyleSheet, View } from 'react-native';

import { colors, radii, spacing } from '@/lib/theme';

import { Icon } from './icon';
import { Text } from './text';

export function RatingPill({ rating, count, size = 'sm' }: { rating: number; count?: number; size?: 'sm' | 'md' }) {
  if (!rating) return null;
  const bg = rating >= 4 ? colors.success : rating >= 3 ? '#7CB518' : colors.warning;
  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`Rated ${rating.toFixed(1)} out of 5${count ? ` from ${count} ratings` : ''}`}>
      <View style={[styles.pill, { backgroundColor: bg }, size === 'md' && styles.md]}>
        <Text variant={size === 'md' ? 'bodyStrong' : 'tiny'} color={colors.white}>
          {rating.toFixed(1)}
        </Text>
        <Icon name="star" size={size === 'md' ? 12 : 9} color={colors.white} />
      </View>
      {count ? (
        <Text variant="small" color={colors.textMuted}>
          ({count.toLocaleString('en-IN')})
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: radii.xs,
  },
  md: { paddingHorizontal: spacing.sm, paddingVertical: 3 },
});
