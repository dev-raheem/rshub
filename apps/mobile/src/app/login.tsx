import { type AuthResponse, loginSchema, zOtp, zPhoneIN } from '@rshub/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AuthHeader, finishAuth } from '@/components/auth/auth-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Screen } from '@/components/ui/screen';
import { InlineError } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { api, ApiError, errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { colors, radii, spacing } from '@/lib/theme';
import { useAuth } from '@/providers/auth';

type Mode = 'otp' | 'password';

export default function LoginScreen() {
  const { redirect, reason } = useLocalSearchParams<{ redirect?: string; reason?: string }>();
  const [mode, setMode] = useState<Mode>('otp');
  return (
    <Screen scroll keyboard edges={['bottom']}>
      <AuthHeader
        title="Welcome to RSHUB"
        subtitle={
          reason === 'wishlist'
            ? 'Sign in to save products to your wishlist.'
            : reason === 'checkout'
              ? 'Sign in to place your order. Your cart is saved.'
              : 'Sign in to track orders, save addresses and check out faster.'
        }
      />
      <View style={styles.tabs} accessibilityRole="tablist">
        {(['otp', 'password'] as const).map((m) => (
          <Pressable
            key={m}
            onPress={() => {
              haptic.select();
              setMode(m);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === m }}
            style={[styles.tab, mode === m && styles.tabActive]}>
            <Text variant="bodyStrong" color={mode === m ? colors.primary : colors.textMuted}>
              {m === 'otp' ? 'Mobile OTP' : 'Email & password'}
            </Text>
          </Pressable>
        ))}
      </View>
      {mode === 'otp' ? <OtpLogin redirect={redirect} /> : <PasswordLogin redirect={redirect} />}
      <View style={styles.footer}>
        <Text variant="body" color={colors.textMuted}>
          New to RSHUB?
        </Text>
        <Pressable onPress={() => router.replace(`/register${redirect ? `?redirect=${encodeURIComponent(redirect)}` : ''}`)} accessibilityRole="link">
          <Text variant="bodyStrong" color={colors.primary}>
            Create an account
          </Text>
        </Pressable>
      </View>
      <Text variant="small" color={colors.textSubtle} center style={{ marginTop: spacing.lg }}>
        By continuing you agree to RSHUB&apos;s Terms of Use and Privacy Policy.
      </Text>
    </Screen>
  );
}

function PasswordLogin({ redirect }: { redirect?: string }) {
  const { completeSignIn } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setFormError(null);
    const parsed = loginSchema.safeParse({ identifier, password });
    if (!parsed.success) {
      const e: Record<string, string> = {};
      for (const i of parsed.error.issues) e[String(i.path[0])] ??= i.path[0] === 'identifier' ? 'Enter your email or mobile number' : 'Enter your password';
      setErrors(e);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const res = await api.post<AuthResponse>('/auth/login', parsed.data, { anonymous: true });
      await completeSignIn(res);
      haptic.success();
      finishAuth(router, redirect);
    } catch (e) {
      haptic.error();
      if (e instanceof ApiError && Object.keys(e.fieldErrors).length) setErrors(e.fieldErrors);
      setFormError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <InlineError message={formError} />
      <Input
        label="Email or mobile number"
        icon="mail"
        value={identifier}
        onChangeText={setIdentifier}
        autoCapitalize="none"
        autoComplete="username"
        keyboardType="email-address"
        textContentType="username"
        error={errors.identifier}
        returnKeyType="next"
      />
      <Input
        label="Password"
        icon="lock"
        value={password}
        onChangeText={setPassword}
        secure
        autoComplete="current-password"
        textContentType="password"
        error={errors.password}
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <Pressable onPress={() => router.push('/forgot-password')} style={{ alignSelf: 'flex-end', marginBottom: spacing.lg }} accessibilityRole="link">
        <Text variant="smallStrong" color={colors.primary}>
          Forgot password?
        </Text>
      </Pressable>
      <Button title="Sign in" size="lg" fullWidth loading={busy} onPress={submit} />
    </View>
  );
}

function OtpLogin({ redirect }: { redirect?: string }) {
  const { completeSignIn } = useAuth();
  const [phone, setPhone] = useState('');
  const [normalized, setNormalized] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [needsName, setNeedsName] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current);
  }, []);

  const startCountdown = (seconds: number) => {
    setResendIn(seconds);
    if (timer.current) clearInterval(timer.current);
    timer.current = setInterval(() => {
      setResendIn((s) => {
        if (s <= 1 && timer.current) clearInterval(timer.current);
        return Math.max(0, s - 1);
      });
    }, 1000);
  };

  const requestOtp = async () => {
    setError(null);
    const parsed = zPhoneIN.safeParse(phone);
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message ?? 'Enter a valid mobile number');
      return;
    }
    setFieldError(null);
    setBusy(true);
    try {
      const res = await api.post<{ expiresInSeconds: number; resendInSeconds: number }>(
        '/auth/otp/request',
        { phone: parsed.data, purpose: 'LOGIN' },
        { anonymous: true },
      );
      setNormalized(parsed.data);
      startCountdown(res.resendInSeconds);
      haptic.success();
    } catch (e) {
      haptic.error();
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    if (!normalized) return;
    setError(null);
    const parsedCode = zOtp.safeParse(code);
    if (!parsedCode.success) {
      setFieldError('Enter the 6-digit code');
      return;
    }
    if (needsName && name.trim().length < 2) {
      setFieldError('Tell us your name');
      return;
    }
    setFieldError(null);
    setBusy(true);
    try {
      const res = await api.post<AuthResponse>(
        '/auth/otp/verify',
        { phone: normalized, code: parsedCode.data, purpose: 'LOGIN', ...(needsName ? { name: name.trim() } : {}) },
        { anonymous: true },
      );
      await completeSignIn(res);
      haptic.success();
      finishAuth(router, redirect);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'NAME_REQUIRED') {
        setNeedsName(true);
        setError(null);
      } else {
        haptic.error();
        setError(errorMessage(e));
      }
    } finally {
      setBusy(false);
    }
  };

  if (!normalized) {
    return (
      <View>
        <InlineError message={error} />
        <Input
          label="Mobile number"
          prefix="+91"
          value={phone}
          onChangeText={(t) => setPhone(t.replace(/[^\d]/g, '').slice(0, 10))}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          maxLength={10}
          error={fieldError}
          hint="We'll send a 6-digit code by SMS"
          returnKeyType="send"
          onSubmitEditing={requestOtp}
        />
        <Button title="Get OTP" size="lg" fullWidth loading={busy} onPress={requestOtp} />
      </View>
    );
  }

  return (
    <View>
      <InlineError message={error} />
      <View style={styles.sentTo}>
        <Text variant="body" color={colors.textMuted}>
          Code sent to <Text variant="bodyStrong">+91 {normalized.slice(-10)}</Text>
        </Text>
        <Pressable
          onPress={() => {
            setNormalized(null);
            setCode('');
            setNeedsName(false);
          }}
          accessibilityRole="button">
          <Text variant="smallStrong" color={colors.primary}>
            Change
          </Text>
        </Pressable>
      </View>
      <Input
        label="Enter OTP"
        value={code}
        onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={6}
        autoFocus
        error={!needsName ? fieldError : null}
        style={{ letterSpacing: 6, fontSize: 18 }}
      />
      {needsName ? (
        <Input
          label="Your full name"
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
          autoComplete="name"
          hint="New here? Tell us your name to create your RSHUB account."
          error={fieldError}
          autoFocus
        />
      ) : null}
      <Button title={needsName ? 'Create account' : 'Verify & continue'} size="lg" fullWidth loading={busy} onPress={verify} />
      <View style={styles.resend}>
        {resendIn > 0 ? (
          <Text variant="small" color={colors.textMuted}>
            Resend code in 0:{String(resendIn).padStart(2, '0')}
          </Text>
        ) : (
          <Pressable onPress={requestOtp} disabled={busy} accessibilityRole="button">
            <Text variant="smallStrong" color={colors.primary}>
              Resend OTP
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    backgroundColor: colors.gray[100],
    borderRadius: radii.md,
    padding: 4,
    marginBottom: spacing.xl,
  },
  tab: { flex: 1, alignItems: 'center', paddingVertical: spacing.sm + 2, borderRadius: radii.sm },
  tabActive: { backgroundColor: colors.white },
  footer: { flexDirection: 'row', justifyContent: 'center', gap: spacing.xs, marginTop: spacing.xxl },
  sentTo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.lg },
  resend: { alignItems: 'center', marginTop: spacing.lg },
});
