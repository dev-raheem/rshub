'use client';

import { zEmail } from '@rshub/shared';
import { CheckCircle2, Mail } from 'lucide-react';
import { useId, useState } from 'react';
import { api, ApiError, errorMessage } from '@/lib/api';

/** Footer newsletter signup (POST /newsletter, idempotent). */
export function NewsletterForm() {
  const id = useId();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');

  const submit = async () => {
    const parsed = zEmail.safeParse(email);
    if (!parsed.success) {
      setError('Enter a valid email address');
      return;
    }
    setState('busy');
    setError(null);
    try {
      await api('/newsletter', { method: 'POST', body: { email: parsed.data, source: 'footer' } });
      setState('done');
    } catch (err) {
      setState('idle');
      if (err instanceof ApiError && err.status === 429) setError('Too many attempts. Please try again in a minute.');
      else setError(err instanceof ApiError ? (err.fieldErrors().email ?? errorMessage(err)) : errorMessage(err));
    }
  };

  if (state === 'done') {
    return (
      <p role="status" className="flex items-start gap-2 rounded-xl bg-white/10 px-4 py-3 text-sm text-white">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success-500" aria-hidden />
        You&apos;re subscribed! Watch your inbox for the best deals and new arrivals.
      </p>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <label htmlFor={id} className="sr-only">
        Email address
      </label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Mail className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-gray-400" aria-hidden />
          <input
            id={id}
            type="email"
            autoComplete="email"
            placeholder="Your email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={!!error}
            aria-describedby={error ? `${id}-err` : undefined}
            className="h-11 w-full rounded-xl border border-white/15 bg-white/10 pr-3 pl-9 text-sm text-white placeholder:text-gray-400 focus:border-brand-400 focus:ring-4 focus:ring-brand-500/30 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={state === 'busy'}
          className="h-11 shrink-0 rounded-xl bg-accent-500 px-4 text-sm font-semibold text-white transition-colors hover:bg-accent-600 disabled:opacity-60"
        >
          {state === 'busy' ? 'Subscribing…' : 'Subscribe'}
        </button>
      </div>
      {error && (
        <p id={`${id}-err`} role="alert" className="mt-2 text-xs font-medium text-red-300">
          {error}
        </p>
      )}
    </form>
  );
}
