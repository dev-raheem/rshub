'use client';

import { Switch as S } from 'radix-ui';
import { cn } from '@/lib/utils';

/** Accessible on/off switch (Radix). Pair it with a visible label via `id` + <label htmlFor>. */
export function Switch({
  id,
  checked,
  onCheckedChange,
  disabled,
  label,
  className,
}: {
  id?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  /** accessible name when there is no visible <label htmlFor={id}> */
  label?: string;
  className?: string;
}) {
  return (
    <S.Root
      id={id}
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      aria-label={label}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full bg-gray-300 transition-colors',
        'data-[state=checked]:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
    >
      <S.Thumb className="block size-5 translate-x-0.5 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-[22px]" />
    </S.Root>
  );
}
