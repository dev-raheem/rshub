import { changePasswordSchema, type SessionUser, zName } from '@rshub/shared';
import { useState } from 'react';
import { Switch, View } from 'react-native';

import { AuthGate } from '@/components/auth-gate';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/misc';
import { Screen } from '@/components/ui/screen';
import { InlineError } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { api, ApiError, errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { colors, spacing } from '@/lib/theme';
import { useAuth } from '@/providers/auth';

export default function ProfileScreen() {
  return (
    <AuthGate>
      <Profile />
    </AuthGate>
  );
}

function Profile() {
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [marketing, setMarketing] = useState(user?.marketingOptIn ?? false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [pwErrors, setPwErrors] = useState<Record<string, string>>({});
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [changing, setChanging] = useState(false);

  const save = async () => {
    const parsed = zName.safeParse(name);
    if (!parsed.success) {
      setNameError(parsed.error.issues[0]?.message ?? 'Enter your name');
      return;
    }
    setNameError(null);
    setSaving(true);
    try {
      const u = await api.patch<SessionUser>('/me/profile', { name: parsed.data, marketingOptIn: marketing });
      setUser(u);
      haptic.success();
      setMsg({ ok: true, text: 'Profile updated' });
    } catch (e) {
      setMsg({ ok: false, text: errorMessage(e) });
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async () => {
    const parsed = changePasswordSchema.safeParse({ currentPassword: current, newPassword: next });
    if (!parsed.success) {
      const e: Record<string, string> = {};
      for (const i of parsed.error.issues) e[String(i.path[0])] ??= i.message;
      setPwErrors(e);
      return;
    }
    setPwErrors({});
    setChanging(true);
    try {
      await api.post('/auth/password/change', parsed.data);
      haptic.success();
      setCurrent('');
      setNext('');
      setPwMsg({ ok: true, text: 'Password changed. Other devices have been signed out.' });
    } catch (e) {
      if (e instanceof ApiError) setPwErrors(e.fieldErrors);
      setPwMsg({ ok: false, text: errorMessage(e) });
    } finally {
      setChanging(false);
    }
  };

  return (
    <Screen scroll keyboard>
      <Card>
        <Text variant="h3" style={{ marginBottom: spacing.md }}>
          Personal details
        </Text>
        {msg && !msg.ok ? <InlineError message={msg.text} /> : null}
        <Input label="Full name" value={name} onChangeText={setName} autoCapitalize="words" error={nameError} />
        <Input label="Email" value={user?.email ?? 'Not added'} editable={false} hint={user?.email ? (user.emailVerified ? 'Verified' : 'Not verified yet') : undefined} />
        <Input label="Mobile" value={user?.phone ?? 'Not added'} editable={false} hint={user?.phone ? (user.phoneVerified ? 'Verified' : 'Not verified yet') : undefined} />
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: spacing.lg }}>
          <Text variant="body" style={{ flex: 1 }}>
            Send me offers and deals
          </Text>
          <Switch value={marketing} onValueChange={setMarketing} trackColor={{ true: colors.primary, false: colors.gray[300] }} accessibilityLabel="Send me offers and deals" />
        </View>
        <Button title="Save changes" loading={saving} onPress={save} />
        {msg?.ok ? (
          <Text variant="smallStrong" color={colors.success} style={{ marginTop: spacing.sm }}>
            {msg.text}
          </Text>
        ) : null}
      </Card>

      <Card style={{ marginTop: spacing.md }}>
        <Text variant="h3" style={{ marginBottom: spacing.md }}>
          Change password
        </Text>
        {pwMsg && !pwMsg.ok ? <InlineError message={pwMsg.text} /> : null}
        <Input label="Current password" value={current} onChangeText={setCurrent} secure autoComplete="current-password" error={pwErrors.currentPassword} />
        <Input label="New password" value={next} onChangeText={setNext} secure autoComplete="new-password" hint="At least 8 characters with a letter and a number" error={pwErrors.newPassword} />
        <Button title="Update password" variant="secondary" loading={changing} onPress={changePassword} />
        {pwMsg?.ok ? (
          <Text variant="smallStrong" color={colors.success} style={{ marginTop: spacing.sm }}>
            {pwMsg.text}
          </Text>
        ) : null}
        <Text variant="small" color={colors.textMuted} style={{ marginTop: spacing.md }}>
          Signed up with a mobile OTP and never set a password? Use “Forgot password” on the sign-in screen with your email.
        </Text>
      </Card>
    </Screen>
  );
}
