'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { forgotPasswordSchema, zPassword } from '@rshub/shared';
import { CircleCheck, KeyRound, MailCheck, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { errorCode, fieldErrorsOf } from '../account/errors';
import { Alert } from '../account/kit/alert';
import { PasswordInput, PasswordRules } from '../account/kit/password-input';
import { authErrorMessage } from './auth-errors';
import { AuthHeading, AuthSwitch } from './auth-ui';

export function ForgotPasswordView() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(forgotPasswordSchema), defaultValues: { email: '' } });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api('/auth/password/forgot', { method: 'POST', body: values });
      setSentTo(values.email);
    } catch (err) {
      const f = fieldErrorsOf(err);
      if (f.email) setError('email', { message: f.email });
      else setFormError(authErrorMessage(err));
    }
  });

  if (sentTo) {
    return (
      <div className="animate-fade-in">
        <AuthHeading
          icon={<MailCheck />}
          title="Check your inbox"
          description={
            <>
              If an RSHUB account exists for <strong className="text-navy-900">{sentTo}</strong>, we’ve sent a link to reset your password. The link
              expires in 30 minutes.
            </>
          }
        />
        <Alert tone="info">Didn’t get it? Check your spam folder, or try again in a minute. Signed up with your mobile? Sign in with OTP instead.</Alert>
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <Button variant="outline" onClick={() => setSentTo(null)}>
            Try another email
          </Button>
          <Button asChild variant="secondary">
            <Link href="/login">Back to sign in</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <AuthHeading icon={<KeyRound />} title="Forgot your password?" description="Enter the email on your account and we’ll send you a secure reset link." />
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <Alert tone="danger">{formError}</Alert>}
        <Field label="Email address" htmlFor="email" error={errors.email?.message}>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? 'email-error' : undefined}
            {...register('email')}
          />
        </Field>
        <Button type="submit" size="lg" fullWidth loading={isSubmitting}>
          Send reset link
        </Button>
      </form>
      <AuthSwitch>
        Remembered it?{' '}
        <Link href="/login" className="font-semibold text-brand-600 hover:underline">
          Sign in
        </Link>
      </AuthSwitch>
    </div>
  );
}

const resetFormSchema = z
  .object({ password: zPassword, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: 'Passwords don’t match', path: ['confirm'] });

/** Reset tokens are 20–200 chars (resetPasswordSchema); anything else is clearly broken. */
export function looksLikeToken(token: string | null): token is string {
  return !!token && token.length >= 20 && token.length <= 200;
}

export function ResetPasswordView() {
  const token = useSearchParams().get('token');
  const [done, setDone] = useState(false);
  const [tokenInvalid, setTokenInvalid] = useState(!looksLikeToken(token));
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(resetFormSchema), defaultValues: { password: '', confirm: '' } });
  const password = useWatch({ control, name: 'password' }) ?? '';

  const onSubmit = handleSubmit(async ({ password }) => {
    setFormError(null);
    try {
      await api('/auth/password/reset', { method: 'POST', body: { token, password } });
      setDone(true);
    } catch (err) {
      if (errorCode(err) === 'INVALID_TOKEN') return setTokenInvalid(true);
      const f = fieldErrorsOf(err);
      if (f.password) setError('password', { message: f.password });
      else setFormError(authErrorMessage(err));
    }
  });

  if (tokenInvalid) {
    return (
      <div className="animate-fade-in">
        <AuthHeading
          icon={<TriangleAlert />}
          title="This reset link has expired"
          description="Password reset links work once and expire after 30 minutes. Request a fresh link to continue."
        />
        <Button asChild size="lg" fullWidth>
          <Link href="/forgot-password">Request a new link</Link>
        </Button>
      </div>
    );
  }

  if (done) {
    return (
      <div className="animate-fade-in">
        <AuthHeading
          icon={<CircleCheck />}
          title="Password updated"
          description="Your password has been changed and you’ve been signed out of other devices. Sign in with your new password."
        />
        <Button asChild size="lg" fullWidth>
          <Link href="/login">Sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <AuthHeading icon={<KeyRound />} title="Choose a new password" description="Use at least 8 characters with a letter and a number." />
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <Alert tone="danger">{formError}</Alert>}
        <Field label="New password" htmlFor="password" error={errors.password?.message}>
          <PasswordInput id="password" autoComplete="new-password" aria-invalid={!!errors.password} aria-describedby="reset-rules" {...register('password')} />
          <PasswordRules id="reset-rules" value={password} />
        </Field>
        <Field label="Confirm new password" htmlFor="confirm" error={errors.confirm?.message}>
          <PasswordInput
            id="confirm"
            autoComplete="new-password"
            aria-invalid={!!errors.confirm}
            aria-describedby={errors.confirm ? 'confirm-error' : undefined}
            {...register('confirm')}
          />
        </Field>
        <Button type="submit" size="lg" fullWidth loading={isSubmitting}>
          Update password
        </Button>
      </form>
    </div>
  );
}
