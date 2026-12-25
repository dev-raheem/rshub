import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Card section used across admin detail pages. */
export function Panel({
  title,
  description,
  action,
  children,
  className,
  bodyClassName,
  id,
}: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  id?: string;
}) {
  return (
    <section id={id} className={cn('rounded-2xl border border-gray-200/80 bg-white shadow-card', className)} aria-labelledby={id && title ? `${id}-title` : undefined}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            {title && (
              <h2 id={id ? `${id}-title` : undefined} className="text-[0.95rem] font-bold text-navy-900">
                {title}
              </h2>
            )}
            {description && <p className="mt-0.5 text-xs text-gray-500">{description}</p>}
          </div>
          {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
        </div>
      )}
      <div className={cn('p-4 sm:p-5', bodyClassName)}>{children}</div>
    </section>
  );
}

/** Definition list of label/value pairs. */
export function DetailList({ items, className, cols = 1 }: { items: { label: string; value: ReactNode; hidden?: boolean }[]; className?: string; cols?: 1 | 2 }) {
  return (
    <dl className={cn('grid gap-x-6 gap-y-3 text-sm', cols === 2 && 'sm:grid-cols-2', className)}>
      {items
        .filter((i) => !i.hidden)
        .map((i) => (
          <div key={i.label} className="min-w-0">
            <dt className="text-xs font-medium text-gray-500">{i.label}</dt>
            <dd className="mt-0.5 break-words text-navy-900">{i.value ?? '—'}</dd>
          </div>
        ))}
    </dl>
  );
}
