import { cn } from '@/lib/utils';

export function CharCount({ value, max, min }: { value: string; max: number; min?: number }) {
  const n = value.trim().length;
  const bad = n > max || (min != null && n > 0 && n < min);
  return (
    <span className={cn('text-xs tabular-nums', bad ? 'font-semibold text-danger-500' : n > max * 0.9 ? 'text-amber-600' : 'text-gray-400')} aria-live="polite">
      {n}/{max}
    </span>
  );
}
