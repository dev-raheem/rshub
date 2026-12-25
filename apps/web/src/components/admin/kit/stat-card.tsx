import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { formatDelta } from '../lib/format';

/** KPI tile: label, big value, optional delta vs a previous period and a footnote. */
export function StatCard({
  label,
  value,
  icon,
  delta,
  deltaLabel = 'vs previous period',
  hint,
  href,
  tone = 'brand',
  loading,
}: {
  label: string;
  value: ReactNode;
  icon?: ReactNode;
  /** fraction (0.12 = +12%); null = "new"; undefined hides it */
  delta?: number | null;
  deltaLabel?: string;
  hint?: ReactNode;
  href?: string;
  tone?: 'brand' | 'accent' | 'success' | 'warning' | 'danger' | 'navy';
  loading?: boolean;
}) {
  const tones = {
    brand: 'bg-brand-50 text-brand-600',
    accent: 'bg-accent-50 text-accent-600',
    success: 'bg-success-50 text-success-500',
    warning: 'bg-warning-50 text-amber-600',
    danger: 'bg-danger-50 text-danger-500',
    navy: 'bg-navy-900 text-white',
  }[tone];
  const body = (
    <div className={cn('group h-full rounded-2xl border border-gray-200/80 bg-white p-4 shadow-card transition-shadow sm:p-5', href && 'hover:shadow-card-hover')}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[0.8rem] font-semibold text-gray-500">{label}</p>
        {icon && <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl [&_svg]:size-[1.1rem]', tones)}>{icon}</span>}
      </div>
      {loading ? (
        <Skeleton className="mt-2 h-8 w-28" />
      ) : (
        <p className="mt-1 font-display text-2xl font-extrabold tracking-tight text-navy-900 tabular-nums sm:text-[1.65rem]">{value}</p>
      )}
      <div className="mt-2 flex min-h-5 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500">
        {delta !== undefined && !loading && (
          <span
            className={cn(
              'inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-semibold',
              delta == null ? 'bg-brand-50 text-brand-700' : delta >= 0 ? 'bg-success-50 text-success-500' : 'bg-danger-50 text-danger-500',
            )}
          >
            {delta != null && (delta >= 0 ? <ArrowUpRight className="size-3.5" aria-hidden /> : <ArrowDownRight className="size-3.5" aria-hidden />)}
            {formatDelta(delta)}
            <span className="sr-only"> {deltaLabel}</span>
          </span>
        )}
        {delta !== undefined && !loading && <span aria-hidden>{deltaLabel}</span>}
        {hint && <span>{hint}</span>}
      </div>
    </div>
  );
  return href ? (
    <Link href={href} className="block rounded-2xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-100">
      {body}
    </Link>
  ) : (
    body
  );
}
