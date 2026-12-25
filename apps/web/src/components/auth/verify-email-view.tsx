'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, MailWarning } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { errorCode } from '../account/errors';
import { useSessionState } from '../account/session';
import { authErrorMessage } from './auth-errors';
import { AuthHeading } from './auth-ui';
import { looksLikeToken } from './password-reset-views';

/** /verify-email?token= — confirms the address once (POST /auth/email/verify) and refreshes the session. */
export function VerifyEmailView() {
  const token = useSearchParams().get('token');
  const qc = useQueryClient();
  const { user } = useSessionState();
  const started = useRef(false);
  const verify = useMutation({
    mutationFn: () => api('/auth/email/verify', { method: 'POST', body: { token } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.session }),
  });
  const resend = useMutation({
    mutationFn: () => api('/auth/email/resend', { method: 'POST' }),
    onSuccess: () => toast.success('We’ve sent a new verification link to your email'),
    onError: (err) => toast.error(authErrorMessage(err)),
  });
  const valid = looksLikeToken(token);

  useEffect(() => {
    if (valid && !started.current) {
      started.current = true;
      verify.mutate();
    }
  }, [valid, verify]);

  if (valid && (verify.isPending || verify.isIdle)) {
    return (
      <div className="flex flex-col items-center gap-4 py-14 text-center" role="status">
        <Spinner className="size-8 text-brand-600" />
        <p className="text-sm text-gray-600">Verifying your email address…</p>
      </div>
    );
  }

  if (verify.isSuccess) {
    return (
      <div className="animate-fade-in">
        <AuthHeading icon={<CircleCheck />} title="Email verified" description="Thanks! Your email address is confirmed. You’ll receive order updates and receipts there." />
        <div className="grid gap-3 sm:grid-cols-2">
          <Button asChild size="lg">
            <Link href="/">Start shopping</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href={user ? '/account/profile' : '/login'}>{user ? 'Go to my profile' : 'Sign in'}</Link>
          </Button>
        </div>
      </div>
    );
  }

  const expired = !valid || errorCode(verify.error) === 'INVALID_TOKEN';
  return (
    <div className="animate-fade-in">
      <AuthHeading
        icon={<MailWarning />}
        title={expired ? 'This verification link has expired' : 'We couldn’t verify your email'}
        description={
          expired
            ? 'Verification links are valid for 24 hours and work once. Request a new link from your account.'
            : authErrorMessage(verify.error)
        }
      />
      <div className="grid gap-3 sm:grid-cols-2">
        {user ? (
          user.emailVerified ? (
            <Button asChild size="lg">
              <Link href="/account/profile">Your email is already verified</Link>
            </Button>
          ) : (
            <Button size="lg" loading={resend.isPending} onClick={() => resend.mutate()}>
              Send a new link
            </Button>
          )
        ) : (
          <Button asChild size="lg">
            <Link href={`/login?next=${encodeURIComponent('/account/profile')}`}>Sign in to resend</Link>
          </Button>
        )}
        {!expired && (
          <Button size="lg" variant="outline" onClick={() => verify.mutate()} loading={verify.isPending}>
            Try again
          </Button>
        )}
      </div>
    </div>
  );
}
