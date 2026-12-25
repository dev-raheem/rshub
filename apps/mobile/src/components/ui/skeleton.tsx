import { useEffect, useState } from 'react';
import { Animated, type DimensionValue, StyleSheet, View, type ViewStyle } from 'react-native';

import { colors, radii, spacing } from '@/lib/theme';

export function Skeleton({
  width = '100%',
  height = 14,
  radius = radii.sm,
  style,
}: {
  width?: DimensionValue;
  height?: DimensionValue;
  radius?: number;
  style?: ViewStyle;
}) {
  const [opacity] = useState(() => new Animated.Value(0.5));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width, height, borderRadius: radius, backgroundColor: colors.gray[200], opacity }, style]}
    />
  );
}

export function ProductCardSkeleton({ width }: { width?: number }) {
  return (
    <View style={[styles.card, width ? { width } : { flex: 1 }]}>
      <Skeleton height={140} radius={radii.md} />
      <Skeleton height={12} style={{ marginTop: spacing.sm }} />
      <Skeleton height={12} width="70%" style={{ marginTop: spacing.xs }} />
      <Skeleton height={16} width="50%" style={{ marginTop: spacing.sm }} />
    </View>
  );
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <View style={{ padding: spacing.lg, gap: spacing.lg }} accessibilityLabel="Loading" accessible>
      {Array.from({ length: rows }).map((_, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: spacing.md }}>
          <Skeleton width={64} height={64} radius={radii.md} />
          <View style={{ flex: 1, gap: spacing.sm, justifyContent: 'center' }}>
            <Skeleton height={14} width="80%" />
            <Skeleton height={12} width="50%" />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.sm, backgroundColor: colors.white, borderRadius: radii.md },
});
