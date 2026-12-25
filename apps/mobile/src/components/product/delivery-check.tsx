import { zPincode } from '@rshub/shared';
import { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { api, errorMessage } from '@/lib/api';
import { getJSON, KEYS, setJSON } from '@/lib/storage';
import { colors, fonts, radii, spacing } from '@/lib/theme';

interface Serviceability {
  serviceable: boolean;
  etaDays: number | null;
  deliveryEstimate: string | null;
  codAvailable: boolean;
}

export function DeliveryCheck({ productId, fallbackEstimate, productCod }: { productId: string; fallbackEstimate: string; productCod: boolean }) {
  const [pincode, setPincode] = useState('');
  const [result, setResult] = useState<Serviceability | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const check = async (pin: string) => {
    const parsed = zPincode.safeParse(pin);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter a valid 6-digit PIN code');
      setResult(null);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.get<Serviceability>('/shipping/serviceability', { pincode: parsed.data, productId });
      setResult(res);
      void setJSON(KEYS.pincode, parsed.data);
    } catch (e) {
      setError(errorMessage(e));
      setResult(null);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void getJSON<string | null>(KEYS.pincode, null).then((p) => {
      if (p) {
        setPincode(p);
        void check(p);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId]);

  return (
    <View>
      <View style={styles.row}>
        <Icon name="location" size={18} color={colors.primary} />
        <TextInput
          value={pincode}
          onChangeText={(t) => setPincode(t.replace(/\D/g, '').slice(0, 6))}
          placeholder="Enter delivery PIN code"
          placeholderTextColor={colors.textSubtle}
          keyboardType="number-pad"
          maxLength={6}
          style={styles.input}
          accessibilityLabel="Delivery PIN code"
          returnKeyType="done"
          onSubmitEditing={() => check(pincode)}
        />
        <Button title="Check" size="sm" variant="secondary" loading={busy} onPress={() => check(pincode)} />
      </View>
      {error ? (
        <Text variant="small" color={colors.danger} style={{ marginTop: spacing.xs }}>
          {error}
        </Text>
      ) : result ? (
        result.serviceable ? (
          <View style={{ marginTop: spacing.sm, gap: 4 }}>
            <Line icon="truck" text={result.deliveryEstimate ?? fallbackEstimate} strong />
            <Line icon="cash" text={result.codAvailable && productCod ? 'Cash on Delivery available' : 'Cash on Delivery not available for this PIN'} />
          </View>
        ) : (
          <Text variant="small" color={colors.danger} style={{ marginTop: spacing.xs }}>
            Sorry, we don&apos;t deliver to {pincode} yet.
          </Text>
        )
      ) : (
        <View style={{ marginTop: spacing.sm }}>
          <Line icon="truck" text={fallbackEstimate} />
        </View>
      )}
    </View>
  );
}

function Line({ icon, text, strong }: { icon: 'truck' | 'cash'; text: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <Icon name={icon} size={16} color={colors.gray[600]} />
      <Text variant={strong ? 'bodyStrong' : 'body'}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    height: 48,
  },
  input: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: colors.text, paddingVertical: 0 },
});
