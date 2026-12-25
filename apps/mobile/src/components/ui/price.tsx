import { formatINR } from '@rshub/shared';
import { StyleSheet, View } from 'react-native';

import { colors, spacing } from '@/lib/theme';

import { Text } from './text';

export function Price({
  pricePaise,
  mrpPaise,
  discountPercent,
  size = 'md',
}: {
  pricePaise: number;
  mrpPaise?: number;
  discountPercent?: number;
  size?: 'sm' | 'md' | 'lg';
}) {
  const showMrp = !!mrpPaise && mrpPaise > pricePaise;
  const label = `Price ${formatINR(pricePaise)}${showMrp ? `, MRP ${formatINR(mrpPaise)}, ${discountPercent ?? 0} percent off` : ''}`;
  return (
    <View style={styles.row} accessible accessibilityLabel={label}>
      <Text variant={size === 'lg' ? 'h1' : size === 'sm' ? 'bodyStrong' : 'price'} color={colors.text}>
        {formatINR(pricePaise)}
      </Text>
      {showMrp ? (
        <Text variant={size === 'lg' ? 'body' : 'small'} color={colors.textSubtle} style={styles.mrp}>
          {formatINR(mrpPaise)}
        </Text>
      ) : null}
      {showMrp && discountPercent ? (
        <Text variant={size === 'lg' ? 'bodyStrong' : 'smallStrong'} color={colors.success}>
          {discountPercent}% off
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: spacing.xs + 2 },
  mrp: { textDecorationLine: 'line-through' },
});
