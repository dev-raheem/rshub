'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type AuthResponse } from '@rshub/shared';
import { KeyRound, Smartphone } from 'lucide-react';
import { Tabs as T } from 'radix-ui';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { asApiError, fieldErrorsOf } from '../account/errors';
import { Alert } from '../account/kit/alert';
import { PasswordInput } from '../account/kit/password-input';
import { authErrorMessage } from './auth-errors';
import { AuthHeading, AuthSwitch, RedirectingNotice } from './auth-ui';
import { OtpLoginForm } from './otp-login-form';
import { useCompleteSignIn } from './use-complete-sign-in';
import { useNextDestination, useRedirectIfSignedIn, withNext } from './use-auth-redirect';

export function LoginView() {
  const next = useNextDestination('/');
  const redirecting = useRedirectIfSignedIn(next);
  const [tab, setTab] = useState<'otp' | 'password'>('otp');

  if (redirecting) return <RedirectingNotice />;

  return (
    <div className="animate-fade-in">
      <AuthHeading title="Sign in to RSHUB" description="Track orders, save your wishlist and check out faster." />
      <T.Root value={tab} onValueChange={(v) => setTab(v as 'otp' | 'password')}>
        <T.List aria-label="Sign-in method" className="grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1">
          {(
            [
              { value: 'otp', label: 'Mobile OTP', Icon: Smartphone },
              { value: 'password', label: 'Password', Icon: KeyRound },
            ] as const
          ).map(({ value, label, Icon }) => (
            <T.Trigger
              key={value}
              value={value}
              className={cn(
                'flex h-10 items-center justify-center gap-2 rounded-lg text-sm font-semibold text-gray-600 transition-all',
                'data-[state=active]:bg-white data-[state=active]:text-navy-900 data-[state=active]:shadow-sm',
              )}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </T.Trigger>
          ))}
        </T.List>
        <T.Content value="otp" className="pt-6 outline-none">
          <OtpLoginForm next={next} />
        </T.Content>
        <T.Content value="password" className="pt-6 outline-none">
          <PasswordLoginForm next={next} />
        </T.Content>
      </T.Root>
      <AuthSwitch>
        New to RSHUB?{' '}
        <Link href={withNext('/register', next)} className="font-semibold text-brand-600 hover:underline">
          Create an account
        </Link>
      </AuthSwitch>
    </div>
  );
}

function PasswordLoginForm({ next }: { next: string }) {
  const complete = useCompleteSignIn(next);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(loginSchema), defaultValues: { identifier: '', password: '' } });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const res = await api<AuthResponse>('/auth/login', { method: 'POST', body: values });
      await complete(res);
    } catch (err) {
      const fields = fieldErrorsOf(err);
      for (const [path, message] of Object.entries(fields)) {
        if (path === 'identifier' || path === 'password') setError(path, { message });
      }
      if (!Object.keys(fields).length || !asApiError(err)) setFormError(authErrorMessage(err));
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formError && <Alert tone="danger">{formError}</Alert>}
      <Field label="Email or mobile number" htmlFor="identifier" error={errors.identifier?.message}>
        <Input
          id="identifier"
          autoComplete="username"
          inputMode="email"
          placeholder="you@example.com or 98765 43210"
          aria-invalid={!!errors.identifier}
          aria-describedby={errors.identifier ? 'identifier-error' : undefined}
          {...register('identifier')}
        />
      </Field>
      <Field label="Password" htmlFor="password" error={errors.password?.message}>
        <PasswordInput
          id="password"
          autoComplete="current-password"
          aria-invalid={!!errors.password}
          aria-describedby={errors.password ? 'password-error' : undefined}
          {...register('password')}
        />
      </Field>
      <div className="flex justify-end">
        <Link href="/forgot-password" className="text-sm font-semibold text-brand-600 hover:underline">
          Forgot password?
        </Link>
      </div>
      <Button type="submit" size="lg" fullWidth loading={isSubmitting}>
        Sign in
      </Button>
    </form>
  );
}
