import { CircleCheck, CircleExclamationPoint, Info, TriangleExclamationPoint } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

const tones = {
  info: { box: 'border-brand-100 bg-brand-50 text-brand-800', icon: 'text-brand-600', Icon: Info },
  success: { box: 'border-green-200 bg-success-50 text-green-900', icon: 'text-green-700', Icon: CircleCheck },
  warning: { box: 'border-amber-200 bg-warning-50 text-amber-900', icon: 'text-amber-600', Icon: TriangleExclamationPoint },
  danger: { box: 'border-red-200 bg-danger-50 text-red-800', icon: 'text-red-600', Icon: CircleExclamationPoint },
} as const;

export type AlertTone = keyof typeof tones;

/** Inline notice. Danger/warning alerts are announced immediately (role="alert"). */
export function Alert({
  tone = 'info',
  title,
  children,
  action,
  className,
  icon,
}: {
  tone?: AlertTone;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
  icon?: ReactNode;
}) {
  const t = tones[tone];
  const Icon = t.Icon;
  return (
    <div
      role={tone === 'danger' || tone === 'warning' ? 'alert' : 'status'}
      className={cn('flex gap-3 rounded-xl border px-4 py-3 text-sm', t.box, className)}
    >
      <span className={cn('mt-0.5 shrink-0 [&_svg]:size-[18px]', t.icon)} aria-hidden>
        {icon ?? <Icon />}
      </span>
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cn('leading-relaxed', title && 'mt-0.5')}>{children}</div>}
        {action && <div className="mt-2.5 flex flex-wrap gap-2">{action}</div>}
      </div>
    </div>
  );
}
