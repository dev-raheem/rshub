import { Lock } from 'lucide-react';

/** A sensitive value the API only ever returns masked. */
export function Masked({ value, label }: { value: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-sm tracking-wider text-navy-900" aria-label={`${label} (masked) ${value}`}>
      <Lock className="size-3.5 text-gray-400" aria-hidden />
      {value}
    </span>
  );
}
