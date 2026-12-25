'use client';

import { normalizeIndianPhone, type AuthResponse } from '@rshub/shared';
import { ArrowLeft, Pencil } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { asApiError, errorCode } from '../account/errors';
import { formatCountdown } from '../account/format';
import { deadlineIn } from '../account/use-now';
import { Alert } from '../account/kit/alert';
import { authErrorMessage, retryAfterSeconds } from './auth-errors';
import { useSecondsUntil } from './countdown';
import { useCompleteSignIn } from './use-complete-sign-in';
import { digitsOnly, displayPhone, emptyOtp, otpComplete } from './otp';
import { OtpInput } from './otp-input';

interface OtpRequestResponse {
  expiresInSeconds: number;
  resendInSeconds: number;
}

/**
 * Mobile OTP sign-in. Step 1: 10-digit mobile → POST /auth/otp/request. Step 2: 6-digit code →
 * POST /auth/otp/verify. A brand-new number gets 422 NAME_REQUIRED and the same code is resubmitted
 * with a name (the API validates the code without consuming it in that case).
 */
export function OtpLoginForm({ next }: { next: string }) {
  const complete = useCompleteSignIn(next);
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [digits, setDigits] = useState<string[]>(emptyOtp());
  const [needName, setNeedName] = useState(false);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [resendAt, setResendAt] = useState<number | null>(null);
  const resendIn = useSecondsUntil(resendAt);

  const normalized = normalizeIndianPhone(phone);

  async function requestCode(isResend = false) {
    if (!normalized) {
      setPhoneError('Enter a valid 10-digit Indian mobile number');
      return;
    }
    setPhoneError(null);
    setError(null);
    setRequesting(true);
    try {
      const res = await api<OtpRequestResponse>('/auth/otp/request', { method: 'POST', body: { phone: normalized, purpose: 'LOGIN' } });
      setResendAt(deadlineIn(res.resendInSeconds));
      setDigits(emptyOtp());
      setStep('code');
      toast.success(isResend ? 'A new code is on its way' : `Code sent to ${displayPhone(normalized)}`);
    } catch (err) {
      if (errorCode(err) === 'OTP_COOLDOWN') {
        // A code was sent moments ago: let the customer enter it and resend once the timer ends.
        setResendAt(deadlineIn(retryAfterSeconds(err) ?? 30));
        setStep('code');
        setError(authErrorMessage(err));
      } else if (step === 'phone') {
        setPhoneError(authErrorMessage(err));
      } else {
        setError(authErrorMessage(err));
      }
    } finally {
      setRequesting(false);
    }
  }

  async function verify(code = digits.join('')) {
    if (!normalized || code.length !== 6 || verifying) return;
    if (needName && name.trim().length < 2) {
      setNameError('Please enter your full name (at least 2 characters)');
      return;
    }
    setError(null);
    setNameError(null);
    setVerifying(true);
    try {
      const res = await api<AuthResponse>('/auth/otp/verify', {
        method: 'POST',
        body: { phone: normalized, code, purpose: 'LOGIN', ...(needName ? { name: name.trim() } : {}) },
      });
      await complete(res, needName ? `Welcome to RSHUB, ${name.trim().split(/\s+/)[0]}!` : undefined);
    } catch (err) {
      const code = errorCode(err);
      if (code === 'NAME_REQUIRED') {
        setNeedName(true);
      } else {
        if (code === 'OTP_EXPIRED') setDigits(emptyOtp());
        const fieldName = asApiError(err)?.details;
        if (Array.isArray(fieldName) && needName) setNameError(authErrorMessage(err));
        else setError(authErrorMessage(err));
      }
    } finally {
      setVerifying(false);
    }
  }

  if (step === 'phone') {
    return (
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void requestCode();
        }}
        className="space-y-4"
      >
        <Field label="Mobile number" htmlFor="otp-phone" error={phoneError} hint="We’ll text you a 6-digit code. Standard SMS rates may apply.">
          <div className="flex">
            <span className="inline-flex h-11 items-center rounded-l-xl border border-r-0 border-gray-300 bg-gray-50 px-3 text-sm font-semibold text-navy-800">+91</span>
            <Input
              id="otp-phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder="98765 43210"
              value={phone}
              maxLength={14}
              onChange={(e) => setPhone(digitsOnly(e.target.value).slice(0, 12))}
              aria-invalid={!!phoneError}
              aria-describedby={phoneError ? 'otp-phone-error' : undefined}
              className="rounded-l-none"
            />
          </div>
        </Field>
        <Button type="submit" size="lg" fullWidth loading={requesting} disabled={digitsOnly(phone).length < 10}>
          Get OTP
        </Button>
      </form>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void verify();
      }}
      className="space-y-5"
    >
      <div className="flex items-start justify-between gap-3 rounded-xl bg-gray-50 px-4 py-3">
        <div className="text-sm">
          <p className="text-gray-600">Enter the code sent to</p>
          <p className="font-semibold text-navy-900">{displayPhone(normalized)}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setStep('phone');
            setNeedName(false);
            setError(null);
          }}
          className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:underline"
        >
          <Pencil className="size-3.5" aria-hidden /> Change
        </button>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      <OtpInput
        value={digits}
        onChange={(d) => {
          setDigits(d);
          if (error) setError(null);
        }}
        onComplete={(code) => {
          if (!needName) void verify(code);
        }}
        disabled={verifying}
        invalid={!!error}
        autoFocus
      />

      {needName && (
        <div className="animate-slide-up space-y-3 rounded-xl border border-brand-100 bg-brand-50/60 p-4">
          <p className="text-sm font-semibold text-navy-900">Looks like you’re new to RSHUB. What should we call you?</p>
          <Field label="Full name" htmlFor="otp-name" error={nameError}>
            <Input
              id="otp-name"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={!!nameError}
              aria-describedby={nameError ? 'otp-name-error' : undefined}
              autoFocus
              maxLength={80}
            />
          </Field>
          <p className="text-xs text-gray-600">
            By continuing you agree to RSHUB’s{' '}
            <a href="/terms" className="font-semibold text-brand-600 hover:underline">
              Terms of Use
            </a>{' '}
            and{' '}
            <a href="/privacy" className="font-semibold text-brand-600 hover:underline">
              Privacy Policy
            </a>
            .
          </p>
        </div>
      )}

      <Button type="submit" size="lg" fullWidth loading={verifying} disabled={!otpComplete(digits)}>
        {needName ? 'Create account & continue' : 'Verify & continue'}
      </Button>

      <div className="flex items-center justify-between text-sm">
        <button type="button" onClick={() => setStep('phone')} className="inline-flex items-center gap-1 font-medium text-gray-600 hover:text-navy-900">
          <ArrowLeft className="size-4" aria-hidden /> Back
        </button>
        {resendIn > 0 ? (
          <span className="text-gray-500" aria-live="polite">
            Resend code in <span className="font-semibold text-navy-900 tabular-nums">{formatCountdown(resendIn)}</span>
          </span>
        ) : (
          <button type="button" onClick={() => void requestCode(true)} disabled={requesting} className="font-semibold text-brand-600 hover:underline disabled:opacity-50">
            {requesting ? 'Sending…' : 'Resend code'}
          </button>
        )}
      </div>
    </form>
  );
}
