'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { normalizeIndianPhone, registerSchema, type AuthResponse } from '@rshub/shared';
import Link from 'next/link';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { fieldErrorsOf } from '../account/errors';
import { firstName } from '../account/format';
import { Alert } from '../account/kit/alert';
import { PasswordInput, PasswordRules } from '../account/kit/password-input';
import { authErrorField, authErrorMessage } from './auth-errors';
import { AuthHeading, AuthSwitch, RedirectingNotice } from './auth-ui';
import { useCompleteSignIn } from './use-complete-sign-in';
import { useNextDestination, useRedirectIfSignedIn, withNext } from './use-auth-redirect';

/** registerSchema plus the UI-only consent checkbox; mobile is optional (blank allowed). */
export const registerFormSchema = registerSchema.extend({
  phone: z
    .string()
    .trim()
    .refine((v) => v === '' || normalizeIndianPhone(v) !== null, 'Enter a valid 10-digit Indian mobile number'),
  marketingOptIn: z.boolean(),
  acceptTerms: z.boolean().refine((v) => v, 'Please accept the Terms of Use and Privacy Policy to continue'),
});

const FIELDS = ['name', 'email', 'phone', 'password'] as const;

export function RegisterView() {
  const next = useNextDestination('/');
  const redirecting = useRedirectIfSignedIn(next);
  const complete = useCompleteSignIn(next);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(registerFormSchema),
    defaultValues: { name: '', email: '', phone: '', password: '', marketingOptIn: false, acceptTerms: false },
  });
  const password = useWatch({ control, name: 'password' }) ?? '';

  const onSubmit = handleSubmit(async ({ phone, name, email, password, marketingOptIn }) => {
    const rest = { name, email, password, marketingOptIn };
    setFormError(null);
    try {
      const res = await api<AuthResponse>('/auth/register', {
        method: 'POST',
        body: { ...rest, ...(phone ? { phone: normalizeIndianPhone(phone) } : {}) },
      });
      await complete(res, `Welcome to RSHUB, ${firstName(res.user.name)}! Check your inbox to verify your email.`);
    } catch (err) {
      const conflict = authErrorField(err);
      if (conflict) {
        setError(conflict, { message: authErrorMessage(err) });
        return;
      }
      const fields = fieldErrorsOf(err);
      let shown = false;
      for (const f of FIELDS) {
        if (fields[f]) {
          setError(f, { message: fields[f] });
          shown = true;
        }
      }
      if (!shown) setFormError(authErrorMessage(err));
    }
  });

  if (redirecting) return <RedirectingNotice />;

  return (
    <div className="animate-fade-in">
      <AuthHeading title="Create your RSHUB account" description="One account for great prices, fast delivery and easy returns." />
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <Alert tone="danger">{formError}</Alert>}
        <Field label="Full name" htmlFor="name" error={errors.name?.message} required>
          <Input id="name" autoComplete="name" aria-invalid={!!errors.name} aria-describedby={errors.name ? 'name-error' : undefined} {...register('name')} />
        </Field>
        <Field label="Email address" htmlFor="email" error={errors.email?.message} required>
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
        <Field label="Mobile number (optional)" htmlFor="phone" error={errors.phone?.message} hint="For delivery updates and OTP sign-in">
          <div className="flex">
            <span className="inline-flex h-11 items-center rounded-l-xl border border-r-0 border-gray-300 bg-gray-50 px-3 text-sm font-semibold text-navy-800">+91</span>
            <Input
              id="phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder="98765 43210"
              className="rounded-l-none"
              aria-invalid={!!errors.phone}
              aria-describedby={errors.phone ? 'phone-error' : undefined}
              {...register('phone')}
            />
          </div>
        </Field>
        <Field label="Password" htmlFor="new-password" error={errors.password?.message} required>
          <PasswordInput
            id="new-password"
            autoComplete="new-password"
            aria-invalid={!!errors.password}
            aria-describedby="password-rules"
            {...register('password')}
          />
          <PasswordRules id="password-rules" value={password} />
        </Field>

        <div className="space-y-3 pt-1">
          <label className="flex cursor-pointer items-start gap-3 text-sm text-gray-700">
            <input type="checkbox" className="mt-0.5 size-4 shrink-0 rounded border-gray-300 accent-brand-600" {...register('marketingOptIn')} />
            <span>Send me offers, deals and new arrivals by email and SMS. You can unsubscribe any time.</span>
          </label>
          <div>
            <label className="flex cursor-pointer items-start gap-3 text-sm text-gray-700">
              <input
                type="checkbox"
                className="mt-0.5 size-4 shrink-0 rounded border-gray-300 accent-brand-600"
                aria-invalid={!!errors.acceptTerms}
                aria-describedby={errors.acceptTerms ? 'terms-error' : undefined}
                {...register('acceptTerms')}
              />
              <span>
                I agree to RSHUB’s{' '}
                <a href="/terms" target="_blank" rel="noopener" className="font-semibold text-brand-600 hover:underline">
                  Terms of Use
                </a>{' '}
                and{' '}
                <a href="/privacy" target="_blank" rel="noopener" className="font-semibold text-brand-600 hover:underline">
                  Privacy Policy
                </a>
                , and consent to the processing of my personal data as described there.
              </span>
            </label>
            {errors.acceptTerms && (
              <p id="terms-error" role="alert" className="mt-1.5 ml-7 text-xs font-medium text-danger-500">
                {errors.acceptTerms.message}
              </p>
            )}
          </div>
        </div>

        <Button type="submit" size="lg" fullWidth loading={isSubmitting}>
          Create account
        </Button>
      </form>
      <AuthSwitch>
        Already have an account?{' '}
        <Link href={withNext('/login', next)} className="font-semibold text-brand-600 hover:underline">
          Sign in
        </Link>
      </AuthSwitch>
    </div>
  );
}
