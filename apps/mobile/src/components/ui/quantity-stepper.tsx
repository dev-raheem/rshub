import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { haptic } from '@/lib/haptics';
import { colors, radii } from '@/lib/theme';

import { Icon } from './icon';
import { Text } from './text';

export function QuantityStepper({
  value,
  min = 1,
  max = 10,
  onChange,
  busy,
  label = 'Quantity',
}: {
  value: number;
  min?: number;
  max?: number;
  onChange: (v: number) => void;
  busy?: boolean;
  label?: string;
}) {
  const step = (d: number) => {
    const next = value + d;
    if (next < min || next > max || busy) return;
    haptic.select();
    onChange(next);
  };
  return (
    <View
      style={styles.wrap}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min, max, now: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}>
      <Pressable onPress={() => step(-1)} disabled={value <= min} style={styles.btn} hitSlop={6}>
        <Icon name="minus" size={16} color={value <= min ? colors.gray[300] : colors.text} />
      </Pressable>
      <View style={styles.value}>
        {busy ? <ActivityIndicator size="small" color={colors.primary} /> : <Text variant="bodyStrong">{value}</Text>}
      </View>
      <Pressable onPress={() => step(1)} disabled={value >= max} style={styles.btn} hitSlop={6}>
        <Icon name="plus" size={16} color={value >= max ? colors.gray[300] : colors.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    backgroundColor: colors.white,
  },
  btn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  value: { minWidth: 28, alignItems: 'center' },
});
