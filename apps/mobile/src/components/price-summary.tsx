import { formatINR, type PriceSummary } from '@rshub/shared';
import { StyleSheet, View } from 'react-native';

import { colors, spacing } from '@/lib/theme';

import { Card, Divider } from './ui/misc';
import { Text } from './ui/text';

export function PriceSummaryCard({ summary, title = 'Price details', couponCode }: { summary: PriceSummary; title?: string; couponCode?: string | null }) {
  const rows: [string, string, string?][] = [
    [`Price (${summary.itemCount} item${summary.itemCount === 1 ? '' : 's'})`, formatINR(summary.itemsMrpPaise)],
  ];
  if (summary.productDiscountPaise) rows.push(['Discount', `− ${formatINR(summary.productDiscountPaise)}`, colors.success]);
  if (summary.couponDiscountPaise) rows.push([`Coupon${couponCode ? ` (${couponCode})` : ''}`, `− ${formatINR(summary.couponDiscountPaise)}`, colors.success]);
  rows.push(['Delivery', summary.shippingPaise ? formatINR(summary.shippingPaise) : 'FREE', summary.shippingPaise ? undefined : colors.success]);
  if (summary.codFeePaise) rows.push(['COD fee', formatINR(summary.codFeePaise)]);
  return (
    <Card>
      <Text variant="h3" style={{ marginBottom: spacing.md }}>
        {title}
      </Text>
      {rows.map(([l, v, c]) => (
        <View key={l} style={styles.row}>
          <Text variant="body" color={colors.gray[700]}>
            {l}
          </Text>
          <Text variant="bodyMedium" color={c ?? colors.text}>
            {v}
          </Text>
        </View>
      ))}
      <Divider style={{ marginVertical: spacing.md }} />
      <View style={styles.row}>
        <Text variant="h3">Total amount</Text>
        <Text variant="h3">{formatINR(summary.totalPaise)}</Text>
      </View>
      <Text variant="tiny" color={colors.textMuted}>
        Inclusive of GST ({formatINR(summary.taxIncludedPaise)})
      </Text>
      {summary.savingsPaise > 0 ? (
        <View style={styles.save}>
          <Text variant="smallStrong" color={colors.success}>
            You save {formatINR(summary.savingsPaise)} on this order
          </Text>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  save: { marginTop: spacing.md, backgroundColor: colors.successLight, padding: spacing.sm, borderRadius: 8 },
});
