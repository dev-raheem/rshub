import { type Address, addressSchema, INDIAN_STATES, stateName } from '@rshub/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { api, ApiError, errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { colors, radii, spacing } from '@/lib/theme';

import { Button } from './ui/button';
import { Icon } from './ui/icon';
import { Input } from './ui/input';
import { Chip, Sheet } from './ui/misc';
import { InlineError } from './ui/state-views';
import { Text } from './ui/text';

type Form = {
  name: string;
  phone: string;
  line1: string;
  line2: string;
  landmark: string;
  city: string;
  state: string;
  pincode: string;
  type: 'HOME' | 'WORK' | 'OTHER';
  isDefault: boolean;
};

function toForm(a?: Partial<Address> | null, defaults?: { name?: string; phone?: string | null }): Form {
  return {
    name: a?.name ?? defaults?.name ?? '',
    phone: (a?.phone ?? defaults?.phone ?? '').replace(/^\+91/, ''),
    line1: a?.line1 ?? '',
    line2: a?.line2 ?? '',
    landmark: a?.landmark ?? '',
    city: a?.city ?? '',
    state: a?.state ?? '',
    pincode: a?.pincode ?? '',
    type: a?.type ?? 'HOME',
    isDefault: a?.isDefault ?? false,
  };
}

/** Create / edit an address (POST /me/addresses, PATCH /me/addresses/:id), validated with addressSchema. */
export function AddressForm({
  address,
  defaults,
  onSaved,
  submitLabel = 'Save address',
}: {
  address?: Address | null;
  defaults?: { name?: string; phone?: string | null };
  onSaved: (a: Address) => void;
  submitLabel?: string;
}) {
  const [form, setForm] = useState<Form>(() => toForm(address, defaults));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statePicker, setStatePicker] = useState(false);
  const set = <K extends keyof Form>(k: K) => (v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    setFormError(null);
    const parsed = addressSchema.safeParse({
      ...form,
      line2: form.line2.trim() || null,
      landmark: form.landmark.trim() || null,
    });
    if (!parsed.success) {
      const e: Record<string, string> = {};
      for (const i of parsed.error.issues) e[String(i.path[0])] ??= i.path[0] === 'state' ? 'Select your state' : i.message;
      setErrors(e);
      haptic.error();
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const saved = address
        ? await api.patch<Address>(`/me/addresses/${address.id}`, parsed.data)
        : await api.post<Address>('/me/addresses', parsed.data);
      haptic.success();
      onSaved(saved);
    } catch (e) {
      haptic.error();
      if (e instanceof ApiError) setErrors(e.fieldErrors);
      setFormError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <InlineError message={formError} />
      <Input label="Full name" value={form.name} onChangeText={set('name')} autoCapitalize="words" autoComplete="name" error={errors.name} />
      <Input
        label="Mobile number"
        prefix="+91"
        value={form.phone}
        onChangeText={(t) => set('phone')(t.replace(/\D/g, '').slice(0, 10))}
        keyboardType="phone-pad"
        autoComplete="tel"
        error={errors.phone}
      />
      <Input
        label="PIN code"
        value={form.pincode}
        onChangeText={(t) => set('pincode')(t.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        autoComplete="postal-code"
        maxLength={6}
        error={errors.pincode}
      />
      <Input label="Flat, house no., building" value={form.line1} onChangeText={set('line1')} autoComplete="street-address" error={errors.line1} />
      <Input label="Area, street, sector (optional)" value={form.line2} onChangeText={set('line2')} error={errors.line2} />
      <Input label="Landmark (optional)" value={form.landmark} onChangeText={set('landmark')} error={errors.landmark} />
      <Input label="City / town" value={form.city} onChangeText={set('city')} autoCapitalize="words" error={errors.city} />
      <Text variant="smallStrong" color={colors.gray[700]} style={{ marginBottom: 6 }}>
        State
      </Text>
      <Pressable
        onPress={() => setStatePicker(true)}
        style={[styles.select, errors.state && { borderColor: colors.danger }]}
        accessibilityRole="button"
        accessibilityLabel={`State: ${form.state ? stateName(form.state) : 'not selected'}`}>
        <Text variant="body" color={form.state ? colors.text : colors.textSubtle} style={{ flex: 1 }}>
          {form.state ? stateName(form.state) : 'Select state'}
        </Text>
        <Icon name="chevronDown" size={16} color={colors.textMuted} />
      </Pressable>
      {errors.state ? (
        <Text variant="small" color={colors.danger} style={{ marginTop: 4 }}>
          {errors.state}
        </Text>
      ) : null}
      <Text variant="smallStrong" color={colors.gray[700]} style={{ marginTop: spacing.lg, marginBottom: 6 }}>
        Address type
      </Text>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {(['HOME', 'WORK', 'OTHER'] as const).map((t) => (
          <Chip key={t} label={t[0] + t.slice(1).toLowerCase()} selected={form.type === t} onPress={() => set('type')(t)} />
        ))}
      </View>
      <View style={styles.defaultRow}>
        <Text variant="body" style={{ flex: 1 }}>
          Make this my default address
        </Text>
        <Switch
          value={form.isDefault}
          onValueChange={set('isDefault')}
          trackColor={{ true: colors.primary, false: colors.gray[300] }}
          accessibilityLabel="Make this my default address"
        />
      </View>
      <Button title={submitLabel} size="lg" fullWidth loading={busy} onPress={submit} />

      <Sheet visible={statePicker} onClose={() => setStatePicker(false)} title="Select state">
        {INDIAN_STATES.map((s) => (
          <Pressable
            key={s.code}
            onPress={() => {
              set('state')(s.code);
              setStatePicker(false);
            }}
            style={styles.stateRow}
            accessibilityRole="radio"
            accessibilityState={{ checked: form.state === s.code }}>
            <Text variant={form.state === s.code ? 'bodyStrong' : 'body'} color={form.state === s.code ? colors.primary : colors.text}>
              {s.name}
            </Text>
            {form.state === s.code ? <Icon name="check" size={16} color={colors.primary} /> : null}
          </Pressable>
        ))}
      </Sheet>
    </View>
  );
}

export function formatAddress(a: Pick<Address, 'line1' | 'line2' | 'landmark' | 'city' | 'state' | 'pincode'>) {
  return [a.line1, a.line2, a.landmark, `${a.city}, ${stateName(a.state)} ${a.pincode}`].filter(Boolean).join(', ');
}

const styles = StyleSheet.create({
  select: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.white,
  },
  defaultRow: { flexDirection: 'row', alignItems: 'center', marginVertical: spacing.xl },
  stateRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
});
