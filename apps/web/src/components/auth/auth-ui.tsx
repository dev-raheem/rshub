import type { ReactNode } from 'react';
import { Spinner } from '@/components/ui/spinner';

export function AuthHeading({ title, description, icon }: { title: string; description?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="mb-7">
      {icon && <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 [&_svg]:size-6">{icon}</div>}
      <h1 className="font-display text-2xl font-extrabold tracking-tight text-navy-900 sm:text-[1.75rem]">{title}</h1>
      {description && <p className="mt-1.5 text-sm text-gray-600">{description}</p>}
    </div>
  );
}

export function AuthSwitch({ children }: { children: ReactNode }) {
  return <p className="mt-8 border-t border-gray-100 pt-6 text-center text-sm text-gray-600">{children}</p>;
}

export function RedirectingNotice({ label = 'You’re already signed in. Taking you back…' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center gap-3 py-16 text-center text-sm text-gray-600" role="status">
      <Spinner className="size-7 text-brand-600" />
      {label}
    </div>
  );
}

/** Placeholder shown while an auth page's client part loads. */
export function AuthFormSkeleton() {
  return (
    <div aria-hidden className="space-y-4">
      <div className="skeleton h-8 w-2/3 rounded-lg" />
      <div className="skeleton h-4 w-full rounded-lg" />
      <div className="skeleton mt-6 h-11 w-full rounded-xl" />
      <div className="skeleton h-11 w-full rounded-xl" />
      <div className="skeleton h-12 w-full rounded-xl" />
    </div>
  );
}
