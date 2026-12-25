import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center rounded-2xl px-6 py-14 text-center', className)}>
      {icon && <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 [&_svg]:size-8">{icon}</div>}
      <h3 className="text-lg font-bold text-navy-900">{title}</h3>
      {description && <p className="mt-1.5 max-w-md text-sm text-gray-500">{description}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function ErrorState({ title = 'Something went wrong', description, onRetry }: { title?: string; description?: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center rounded-2xl border border-danger-50 bg-danger-50/40 px-6 py-10 text-center">
      <h3 className="text-base font-bold text-navy-900">{title}</h3>
      {description && <p className="mt-1 text-sm text-gray-600">{description}</p>}
      {onRetry && (
        <button onClick={onRetry} className="mt-4 text-sm font-semibold text-brand-600 hover:underline">
          Try again
        </button>
      )}
    </div>
  );
}
