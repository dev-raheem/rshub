'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { changePasswordSchema, type SessionInfo } from '@rshub/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Globe, KeyRound, Laptop, MonitorSmartphone, Smartphone, Tablet } from 'lucide-react';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import { errorCode, fieldErrorsOf, friendlyError } from './errors';
import { describeDevice, relativeTime, type DeviceKind } from './format';
import { ConfirmDialog } from './kit/confirm-dialog';
import { PageHeader } from './kit/page-header';
import { PasswordInput, PasswordRules } from './kit/password-input';
import { ak } from './query-keys';
import { sortSessions } from './security-logic';
import { useNow } from './use-now';

type ChangePasswordValues = z.infer<typeof changePasswordSchema>;

export function SecurityView() {
  return (
    <div className="space-y-6">
      <PageHeader title="Login & security" description="Keep your RSHUB account safe: update your password and sign out of devices you don’t recognise." />
      <ChangePasswordCard />
      <SessionsCard />
    </div>
  );
}

function ChangePasswordCard() {
  const qc = useQueryClient();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    control,
    formState: { errors },
  } = useForm<ChangePasswordValues>({ resolver: zodResolver(changePasswordSchema), defaultValues: { currentPassword: '', newPassword: '' } });
  const newPassword = useWatch({ control, name: 'newPassword' }) ?? '';

  const change = useMutation({
    mutationFn: (body: ChangePasswordValues) => api('/auth/password/change', { method: 'POST', body }),
    onSuccess: () => {
      reset();
      toast.success('Password updated. Other devices have been signed out.');
      void qc.invalidateQueries({ queryKey: ak.authSessions });
    },
    onError: (err) => {
      if (errorCode(err) === 'INVALID_CREDENTIALS') {
        setError('currentPassword', { message: 'Your current password is incorrect.' });
        return;
      }
      const fe = fieldErrorsOf(err);
      let mapped = false;
      for (const k of ['currentPassword', 'newPassword'] as const) {
        if (fe[k]) {
          setError(k, { message: fe[k] });
          mapped = true;
        }
      }
      if (!mapped) toast.error(friendlyError(err));
    },
  });

  return (
    <Card>
      <CardHeader title="Change password" description="Use at least 8 characters with a letter and a number. Changing it signs you out everywhere else." />
      <CardBody>
        <form onSubmit={handleSubmit((v) => change.mutate(v))} noValidate className="grid max-w-md gap-4">
          <Field label="Current password" htmlFor="currentPassword" error={errors.currentPassword?.message} hint="Signed up with a mobile OTP and never set one? Enter any text here.">
            <PasswordInput
              id="currentPassword"
              autoComplete="current-password"
              aria-invalid={!!errors.currentPassword}
              aria-describedby={errors.currentPassword ? 'currentPassword-error' : undefined}
              {...register('currentPassword')}
            />
          </Field>
          <Field label="New password" htmlFor="newPassword" error={errors.newPassword?.message}>
            <PasswordInput
              id="newPassword"
              autoComplete="new-password"
              aria-invalid={!!errors.newPassword}
              aria-describedby={errors.newPassword ? 'newPassword-error newPassword-rules' : 'newPassword-rules'}
              {...register('newPassword')}
            />
            <PasswordRules value={newPassword} id="newPassword-rules" />
          </Field>
          <div>
            <Button type="submit" variant="secondary" loading={change.isPending}>
              <KeyRound className="size-4" aria-hidden /> Update password
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

const DEVICE_ICON: Record<DeviceKind, typeof Laptop> = { mobile: Smartphone, tablet: Tablet, desktop: Laptop, unknown: MonitorSmartphone };

function SessionsCard() {
  const qc = useQueryClient();
  const now = useNow();
  const [revoking, setRevoking] = useState<SessionInfo | null>(null);
  const q = useQuery({ queryKey: ak.authSessions, queryFn: () => api<SessionInfo[]>('/auth/sessions') });
  const revoke = useMutation({
    mutationFn: (id: string) => api(`/auth/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: (_d, id) => {
      qc.setQueryData<SessionInfo[]>(ak.authSessions, (prev) => prev?.filter((s) => s.id !== id));
      void qc.invalidateQueries({ queryKey: ak.authSessions });
      toast.success('Device signed out');
      setRevoking(null);
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  return (
    <Card>
      <CardHeader title="Where you’re signed in" description="Devices that have accessed your account recently." />
      <CardBody className="pt-0">
        {q.isPending ? (
          <ul className="divide-y divide-gray-100">
            {[0, 1, 2].map((i) => (
              <li key={i} className="flex items-center gap-3 py-4">
                <Skeleton className="size-10 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-56" />
                </div>
              </li>
            ))}
          </ul>
        ) : q.isError ? (
          <ErrorState title="We couldn’t load your devices" description={friendlyError(q.error)} onRetry={() => void q.refetch()} />
        ) : q.data.length === 0 ? (
          <EmptyState icon={<MonitorSmartphone />} title="No active sessions" />
        ) : (
          <ul className="divide-y divide-gray-100">
            {sortSessions(q.data).map((s) => {
              const device = describeDevice(s.userAgent);
              const Icon = DEVICE_ICON[device.kind];
              return (
                <li key={s.id} className="flex flex-wrap items-center gap-3 py-4">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-navy-900">
                      {device.label}
                      {s.current && <Badge tone="success">This device</Badge>}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-gray-500">
                      {s.ip && (
                        <span className="inline-flex items-center gap-1">
                          <Globe className="size-3" aria-hidden /> {s.ip}
                        </span>
                      )}
                      <span>Active {now ? relativeTime(s.lastSeenAt, now) : formatDateTime(s.lastSeenAt)}</span>
                      <span>Signed in {formatDateTime(s.createdAt)}</span>
                    </p>
                  </div>
                  {!s.current && (
                    <Button variant="outline" size="sm" onClick={() => setRevoking(s)} disabled={revoke.isPending}>
                      Sign out
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardBody>
      <ConfirmDialog
        open={!!revoking}
        onOpenChange={(o) => !o && setRevoking(null)}
        title="Sign out this device?"
        description={revoking ? `${describeDevice(revoking.userAgent).label} will need to sign in again to use your account.` : undefined}
        confirmLabel="Sign out device"
        loading={revoke.isPending}
        onConfirm={() => revoking && revoke.mutate(revoking.id)}
      />
    </Card>
  );
}
