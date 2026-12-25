import { forgotPasswordSchema } from '@rshub/shared';
import { router } from 'expo-router';
import { useState } from 'react';

import { AuthHeader } from '@/components/auth/auth-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Screen } from '@/components/ui/screen';
import { EmptyState, InlineError } from '@/components/ui/state-views';
import { api, errorMessage } from '@/lib/api';

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(null);
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message ?? 'Enter a valid email address');
      return;
    }
    setFieldError(null);
    setBusy(true);
    try {
      await api.post('/auth/password/forgot', parsed.data, { anonymous: true });
      setSent(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <Screen>
        <EmptyState
          icon="mail"
          title="Check your inbox"
          message={`If an account exists for ${email.trim()}, we've emailed a link to reset your password. The link opens on the RSHUB website.`}
          actionLabel="Back to sign in"
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  return (
    <Screen scroll keyboard>
      <AuthHeader title="Forgot your password?" subtitle="Enter your account email and we'll send you a reset link." />
      <InlineError message={error} />
      <Input
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
        error={fieldError}
        returnKeyType="send"
        onSubmitEditing={submit}
      />
      <Button title="Send reset link" size="lg" fullWidth loading={busy} onPress={submit} />
    </Screen>
  );
}
