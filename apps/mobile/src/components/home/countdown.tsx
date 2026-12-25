import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { colors, radii, spacing } from '@/lib/theme';

function parts(ms: number): [string, string, string] {
  const s = Math.max(0, Math.floor(ms / 1000));
  const pad = (n: number) => String(n).padStart(2, '0');
  // more than a day left: show d / h / m, otherwise h / m / s
  if (s >= 86_400) return [`${Math.floor(s / 86_400)}d`, `${pad(Math.floor((s % 86_400) / 3600))}h`, `${pad(Math.floor((s % 3600) / 60))}m`];
  return [pad(Math.floor(s / 3600)), pad(Math.floor((s % 3600) / 60)), pad(s % 60)];
}

export function Countdown({ endsAt, onEnd }: { endsAt: string; onEnd?: () => void }) {
  const target = new Date(endsAt).getTime();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = target - now;
  useEffect(() => {
    if (left <= 0) onEnd?.();
  }, [left <= 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const [h, m, s] = parts(left);
  return (
    <View style={styles.row} accessible accessibilityLabel={`Ends in ${h} ${m} ${s}`}>
      {[h, m, s].map((v, i) => (
        <View key={i} style={styles.row}>
          <View style={styles.box}>
            <Text variant="smallStrong" color={colors.white}>
              {v}
            </Text>
          </View>
          {i < 2 ? (
            <Text variant="smallStrong" color={colors.accent}>
              :
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  box: { backgroundColor: colors.navy, borderRadius: radii.xs, paddingHorizontal: spacing.xs + 1, paddingVertical: 2, minWidth: 26, alignItems: 'center' },
});
