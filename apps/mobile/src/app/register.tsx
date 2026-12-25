import { type AuthResponse, registerSchema } from '@rshub/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';

import { AuthHeader, finishAuth } from '@/components/auth/auth-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Screen } from '@/components/ui/screen';
import { InlineError } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { api, ApiError, errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { colors, spacing } from '@/lib/theme';
import { useAuth } from '@/providers/auth';

export default function RegisterScreen() {
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const { completeSignIn } = useAuth();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [marketingOptIn, setMarketing] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    setFormError(null);
    const parsed = registerSchema.safeParse({
      name: form.name,
      email: form.email,
      phone: form.phone.trim() ? form.phone : undefined,
      password: form.password,
      marketingOptIn,
    });
    if (!parsed.success) {
      const e: Record<string, string> = {};
      for (const i of parsed.error.issues) e[String(i.path[0])] ??= i.message;
      setErrors(e);
      haptic.error();
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const res = await api.post<AuthResponse>('/auth/register', parsed.data, { anonymous: true });
      await completeSignIn(res);
      haptic.success();
      finishAuth(router, redirect);
    } catch (e) {
      haptic.error();
      if (e instanceof ApiError) setErrors(e.fieldErrors);
      setFormError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll keyboard>
      <AuthHeader title="Create your account" subtitle="Shop lakhs of products from trusted Indian sellers." />
      <InlineError message={formError} />
      <Input label="Full name" value={form.name} onChangeText={set('name')} autoCapitalize="words" autoComplete="name" error={errors.name} />
      <Input
        label="Email"
        value={form.email}
        onChangeText={set('email')}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
        error={errors.email}
      />
      <Input
        label="Mobile number (optional)"
        prefix="+91"
        value={form.phone}
        onChangeText={(t) => set('phone')(t.replace(/\D/g, '').slice(0, 10))}
        keyboardType="phone-pad"
        autoComplete="tel"
        error={errors.phone}
      />
      <Input
        label="Password"
        value={form.password}
        onChangeText={set('password')}
        secure
        autoComplete="new-password"
        textContentType="newPassword"
        hint="At least 8 characters with a letter and a number"
        error={errors.password}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.xl }}>
        <Switch
          value={marketingOptIn}
          onValueChange={setMarketing}
          trackColor={{ true: colors.primary, false: colors.gray[300] }}
          accessibilityLabel="Send me offers and deals"
        />
        <Text variant="body" style={{ flex: 1 }}>
          Send me offers and deals
        </Text>
      </View>
      <Button title="Create account" size="lg" fullWidth loading={busy} onPress={submit} />
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: spacing.xs, marginTop: spacing.xxl }}>
        <Text variant="body" color={colors.textMuted}>
          Already have an account?
        </Text>
        <Pressable onPress={() => router.replace('/login')} accessibilityRole="link">
          <Text variant="bodyStrong" color={colors.primary}>
            Sign in
          </Text>
        </Pressable>
      </View>
    </Screen>
  );
}
