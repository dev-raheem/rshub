'use client';

import { useEffect, useRef, type ClipboardEvent, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';
import { applyOtpBackspace, applyOtpInput, OTP_LENGTH } from './otp';

/**
 * Six single-digit boxes with auto-advance, backspace-to-previous, arrow keys and full-code paste
 * (also SMS autofill through autocomplete="one-time-code" on the first box).
 */
export function OtpInput({
  value,
  onChange,
  onComplete,
  disabled,
  invalid,
  autoFocus,
  idPrefix = 'otp',
}: {
  value: string[];
  onChange: (digits: string[]) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
  idPrefix?: string;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (autoFocus) refs.current[0]?.focus();
  }, [autoFocus]);

  const focus = (i: number) => {
    const el = refs.current[Math.max(0, Math.min(OTP_LENGTH - 1, i))];
    el?.focus();
    el?.select();
  };

  const commit = (digits: string[], nextFocus: number) => {
    onChange(digits);
    focus(nextFocus);
    if (digits.every((d) => d !== '')) onComplete?.(digits.join(''));
  };

  const onKeyDown = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const r = applyOtpBackspace(value, i);
      onChange(r.digits);
      focus(r.focus);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focus(i - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      focus(i + 1);
    }
  };

  const onPaste = (i: number, e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text');
    if (!text) return;
    e.preventDefault();
    const r = applyOtpInput(value, i, text);
    commit(r.digits, r.focus);
  };

  return (
    <div className="flex justify-between gap-2 sm:gap-3" role="group" aria-label="6-digit verification code">
      {value.map((d, i) => (
        <input
          key={i}
          id={`${idPrefix}-${i}`}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={d}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          pattern="[0-9]*"
          maxLength={i === 0 ? OTP_LENGTH : 1}
          disabled={disabled}
          aria-label={`Digit ${i + 1} of ${OTP_LENGTH}`}
          aria-invalid={invalid || undefined}
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => onKeyDown(i, e)}
          onPaste={(e) => onPaste(i, e)}
          onChange={(e) => {
            const r = applyOtpInput(value, i, e.target.value);
            commit(r.digits, r.focus);
          }}
          className={cn(
            'h-13 w-full min-w-0 rounded-xl border border-gray-300 bg-white text-center font-display text-xl font-bold text-navy-900 tabular-nums transition-colors sm:h-14 sm:text-2xl',
            'focus:border-brand-600 focus:ring-4 focus:ring-brand-100 focus:outline-none disabled:bg-gray-50',
            d && 'border-brand-300 bg-brand-50/40',
            invalid && 'border-danger-500 focus:ring-danger-50',
          )}
        />
      ))}
    </div>
  );
}
