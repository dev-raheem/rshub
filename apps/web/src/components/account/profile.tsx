'use client';

import { LIMITS, normalizeIndianPhone, zName, type SessionUser } from '@rshub/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Camera, Mail, Smartphone, Trash2 } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { ErrorState } from '@/components/ui/empty-state';
import { Field, Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { api, uploadFile } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { authErrorMessage, retryAfterSeconds } from '../auth/auth-errors';
import { useSecondsUntil } from '../auth/countdown';
import { digitsOnly, displayPhone, emptyOtp, otpComplete, tenDigitPhone } from '../auth/otp';
import { OtpInput } from '../auth/otp-input';
import { errorCode, fieldErrorsOf, friendlyError } from './errors';
import { formatCountdown } from './format';
import { PageHeader } from './kit/page-header';
import { Switch } from './kit/switch';
import { deadlineIn } from './use-now';
import { UserAvatar } from './user-avatar';

const profileKey = ['me', 'profile'] as const;

function useProfile() {
  return useQuery({ queryKey: profileKey, queryFn: () => api<SessionUser>('/me/profile') });
}

function useSaveProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name?: string; avatarUrl?: string | null; marketingOptIn?: boolean }) => api<SessionUser>('/me/profile', { method: 'PATCH', body }),
    onSuccess: (user) => {
      qc.setQueryData(profileKey, user);
      qc.setQueryData(qk.session, user);
    },
  });
}

export function ProfileView() {
  const profile = useProfile();
  if (profile.isPending) return <ProfileSkeleton />;
  if (profile.isError) return <ErrorState title="We couldn’t load your profile" description={friendlyError(profile.error)} onRetry={() => void profile.refetch()} />;
  return <ProfileForms user={profile.data} />;
}

function ProfileForms({ user }: { user: SessionUser }) {
  return (
    <div className="space-y-5">
      <PageHeader title="Profile" description="Manage your personal details and how we contact you." />
      <PersonalCard user={user} />
      <ContactCard user={user} />
      <PreferencesCard user={user} />
    </div>
  );
}

function PersonalCard({ user }: { user: SessionUser }) {
  const save = useSaveProfile();
  const [name, setName] = useState(user.name);
  const [nameError, setNameError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileId = useId();
  const fileRef = useRef<HTMLInputElement>(null);

  const onName = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = zName.safeParse(name);
    if (!parsed.success) return setNameError(parsed.error.issues[0]?.message ?? 'Enter your name');
    setNameError(null);
    save.mutate(
      { name: parsed.data },
      {
        onSuccess: () => toast.success('Name updated'),
        onError: (err) => setNameError(fieldErrorsOf(err).name ?? friendlyError(err)),
      },
    );
  };

  async function onAvatar(file: File | undefined) {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return void toast.error('Please choose a JPEG, PNG or WebP image.');
    if (file.size > LIMITS.maxUploadBytes) return void toast.error('Please choose an image under 5 MB.');
    setUploading(true);
    try {
      const res = await uploadFile('/uploads/images?purpose=avatar', file);
      await save.mutateAsync({ avatarUrl: res.url });
      toast.success('Profile photo updated');
    } catch (err) {
      toast.error(friendlyError(err, 'We couldn’t update your photo.'));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  return (
    <Card>
      <CardHeader title="Personal details" />
      <CardBody className="space-y-6">
        <div className="flex flex-wrap items-center gap-4">
          <div className="relative">
            <UserAvatar user={user} size={72} />
            {uploading && (
              <span className="absolute inset-0 flex items-center justify-center rounded-full bg-navy-900/50 text-white">
                <Spinner className="size-6" label="Uploading photo" />
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <label
              htmlFor={fileId}
              className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-gray-300 bg-white px-3.5 text-sm font-semibold text-navy-900 hover:border-brand-600 hover:text-brand-700 focus-within:ring-4 focus-within:ring-brand-100"
            >
              <Camera className="size-4" aria-hidden />
              {user.avatarUrl ? 'Change photo' : 'Upload photo'}
              <input ref={fileRef} id={fileId} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={uploading} onChange={(e) => void onAvatar(e.target.files?.[0])} />
            </label>
            {user.avatarUrl && (
              <Button
                size="sm"
                variant="ghost"
                className="h-9"
                disabled={uploading || save.isPending}
                onClick={() => save.mutate({ avatarUrl: null }, { onSuccess: () => toast.success('Photo removed'), onError: (err) => toast.error(friendlyError(err)) })}
              >
                <Trash2 className="size-4" aria-hidden /> Remove
              </Button>
            )}
          </div>
        </div>
        <form onSubmit={onName} noValidate className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field label="Full name" htmlFor="profile-name" error={nameError} className="flex-1">
            <Input id="profile-name" value={name} maxLength={80} autoComplete="name" onChange={(e) => setName(e.target.value)} aria-invalid={!!nameError} aria-describedby={nameError ? 'profile-name-error' : undefined} />
          </Field>
          <Button type="submit" variant="secondary" className="h-11" loading={save.isPending && save.variables?.name !== undefined} disabled={name.trim() === user.name}>
            Save
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}

function ContactCard({ user }: { user: SessionUser }) {
  const [phoneOpen, setPhoneOpen] = useState(false);
  const resend = useMutation({
    mutationFn: () => api('/auth/email/resend', { method: 'POST' }),
    onSuccess: () => toast.success(`Verification link sent to ${user.email}`),
    onError: (err) => toast.error(authErrorMessage(err)),
  });
  return (
    <Card>
      <CardHeader title="Contact details" description="Used for sign-in, order updates and receipts." />
      <CardBody className="divide-y divide-gray-100 py-0">
        <div className="flex flex-wrap items-center gap-3 py-4">
          <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <Mail className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-gray-500">Email</p>
            <p className="flex flex-wrap items-center gap-2 font-medium text-navy-900">
              {user.email ?? 'Not added'}
              {user.email &&
                (user.emailVerified ? (
                  <Badge tone="success">
                    <BadgeCheck className="size-3.5" aria-hidden /> Verified
                  </Badge>
                ) : (
                  <Badge tone="warning">Not verified</Badge>
                ))}
            </p>
          </div>
          {user.email && !user.emailVerified && (
            <Button size="sm" variant="outline" loading={resend.isPending} onClick={() => resend.mutate()}>
              Resend verification link
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 py-4">
          <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <Smartphone className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-gray-500">Mobile</p>
            <p className="flex flex-wrap items-center gap-2 font-medium text-navy-900">
              {user.phone ? displayPhone(user.phone) : 'Not added'}
              {user.phone &&
                (user.phoneVerified ? (
                  <Badge tone="success">
                    <BadgeCheck className="size-3.5" aria-hidden /> Verified
                  </Badge>
                ) : (
                  <Badge tone="warning">Not verified</Badge>
                ))}
            </p>
          </div>
          {(!user.phone || !user.phoneVerified) && (
            <Button size="sm" variant="outline" onClick={() => setPhoneOpen(true)}>
              {user.phone ? 'Verify mobile' : 'Add mobile'}
            </Button>
          )}
          {user.phone && user.phoneVerified && (
            <Button size="sm" variant="ghost" onClick={() => setPhoneOpen(true)}>
              Change
            </Button>
          )}
        </div>
      </CardBody>
      {phoneOpen && <VerifyPhoneDialog initialPhone={user.phone} onClose={() => setPhoneOpen(false)} />}
    </Card>
  );
}

/** OTP purpose VERIFY_PHONE: request a code for the number, then verify it onto the signed-in account. */
function VerifyPhoneDialog({ initialPhone, onClose }: { initialPhone: string | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [phone, setPhone] = useState(tenDigitPhone(initialPhone));
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [digits, setDigits] = useState(emptyOtp());
  const [error, setError] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState<number | null>(null);
  const resendIn = useSecondsUntil(resendAt);
  const normalized = normalizeIndianPhone(phone);

  const request = useMutation({
    mutationFn: () => api<{ resendInSeconds: number }>('/auth/otp/request', { method: 'POST', body: { phone: normalized, purpose: 'VERIFY_PHONE' } }),
    onSuccess: (res) => {
      setResendAt(deadlineIn(res.resendInSeconds));
      setDigits(emptyOtp());
      setStep('code');
      setError(null);
      toast.success(`Code sent to ${displayPhone(normalized)}`);
    },
    onError: (err) => {
      if (errorCode(err) === 'OTP_COOLDOWN') {
        setResendAt(deadlineIn(retryAfterSeconds(err) ?? 30));
        setStep('code');
      }
      setError(authErrorMessage(err));
    },
  });

  const verify = useMutation({
    mutationFn: (code: string) => api<{ user: SessionUser | null }>('/auth/otp/verify', { method: 'POST', body: { phone: normalized, code, purpose: 'VERIFY_PHONE' } }),
    onSuccess: (res) => {
      if (res?.user) {
        qc.setQueryData(qk.session, res.user);
        qc.setQueryData(profileKey, res.user);
      } else {
        void qc.invalidateQueries({ queryKey: qk.session });
        void qc.invalidateQueries({ queryKey: profileKey });
      }
      toast.success('Mobile number verified');
      onClose();
    },
    onError: (err) => {
      if (errorCode(err) === 'OTP_EXPIRED') setDigits(emptyOtp());
      setError(authErrorMessage(err));
    },
  });

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && !verify.isPending && onClose()}
      title={step === 'phone' ? 'Verify your mobile number' : 'Enter the 6-digit code'}
      description={step === 'phone' ? 'We’ll send a one-time code by SMS.' : `Sent to ${displayPhone(normalized)}`}
      size="sm"
    >
      {step === 'phone' ? (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!normalized) return setError('Enter a valid 10-digit Indian mobile number');
            setError(null);
            request.mutate();
          }}
          className="space-y-4"
        >
          <Field label="Mobile number" htmlFor="verify-phone" error={error}>
            <div className="flex">
              <span className="inline-flex h-11 items-center rounded-l-xl border border-r-0 border-gray-300 bg-gray-50 px-3 text-sm font-semibold text-navy-800">+91</span>
              <Input
                id="verify-phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                className="rounded-l-none"
                value={phone}
                onChange={(e) => setPhone(digitsOnly(e.target.value).slice(0, 12))}
                aria-invalid={!!error}
                aria-describedby={error ? 'verify-phone-error' : undefined}
                autoFocus
              />
            </div>
          </Field>
          <Button type="submit" fullWidth variant="secondary" loading={request.isPending} disabled={digitsOnly(phone).length < 10}>
            Send code
          </Button>
        </form>
      ) : (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (otpComplete(digits)) verify.mutate(digits.join(''));
          }}
          className="space-y-4"
        >
          {error && (
            <p role="alert" className="text-sm font-medium text-danger-500">
              {error}
            </p>
          )}
          <OtpInput
            idPrefix="verify-otp"
            value={digits}
            onChange={(d) => {
              setDigits(d);
              if (error) setError(null);
            }}
            onComplete={(code) => verify.mutate(code)}
            disabled={verify.isPending}
            invalid={!!error}
            autoFocus
          />
          <Button type="submit" fullWidth variant="secondary" loading={verify.isPending} disabled={!otpComplete(digits)}>
            Verify
          </Button>
          <div className="flex justify-between text-sm">
            <button type="button" className="font-medium text-gray-600 hover:text-navy-900" onClick={() => setStep('phone')}>
              Change number
            </button>
            {resendIn > 0 ? (
              <span className="text-gray-500">Resend in {formatCountdown(resendIn)}</span>
            ) : (
              <button type="button" className="font-semibold text-brand-600 hover:underline disabled:opacity-50" disabled={request.isPending} onClick={() => request.mutate()}>
                Resend code
              </button>
            )}
          </div>
        </form>
      )}
    </Dialog>
  );
}

function PreferencesCard({ user }: { user: SessionUser }) {
  const save = useSaveProfile();
  const id = useId();
  return (
    <Card>
      <CardHeader title="Communication preferences" />
      <CardBody>
        <div className="flex items-start justify-between gap-4">
          <label htmlFor={id} className="cursor-pointer">
            <span className="block text-sm font-semibold text-navy-900">Offers and recommendations</span>
            <span className="mt-0.5 block text-sm text-gray-600">Deals, new arrivals and personalised offers by email and SMS. Order updates are always sent.</span>
          </label>
          <Switch
            id={id}
            checked={user.marketingOptIn}
            disabled={save.isPending}
            onCheckedChange={(v) =>
              save.mutate(
                { marketingOptIn: v },
                { onSuccess: () => toast.success(v ? 'You’ll receive offers from RSHUB' : 'You’ve unsubscribed from offers'), onError: (err) => toast.error(friendlyError(err)) },
              )
            }
          />
        </div>
      </CardBody>
    </Card>
  );
}

function ProfileSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading profile">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-56 w-full rounded-2xl" />
      <Skeleton className="h-44 w-full rounded-2xl" />
      <Skeleton className="h-28 w-full rounded-2xl" />
    </div>
  );
}
