import { Scale } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Page header for help and policy pages. */
export function InfoHeader({
  eyebrow,
  title,
  intro,
}: {
  eyebrow?: string;
  title: string;
  intro?: ReactNode;
}) {
  return (
    <header className="border-b border-gray-100 pb-6">
      {eyebrow && (
        <p className="text-xs font-bold tracking-wide text-brand-700 uppercase">{eyebrow}</p>
      )}
      <h1 className="mt-1 font-display text-2xl font-extrabold text-navy-900 sm:text-3xl">
        {title}
      </h1>
      {intro && (
        <div className="mt-2 max-w-3xl text-sm leading-relaxed text-gray-600 sm:text-base">
          {intro}
        </div>
      )}
    </header>
  );
}

/** A titled section of long-form text with consistent typography. */
export function Section({
  id,
  title,
  children,
}: {
  id?: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-32 pt-7" aria-labelledby={id ? `${id}-h` : undefined}>
      <h2
        id={id ? `${id}-h` : undefined}
        className="font-display text-lg font-extrabold text-navy-900 sm:text-xl"
      >
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-gray-700 [&_a]:font-semibold [&_a]:text-brand-700 [&_a:hover]:underline [&_li]:pl-1 [&_ol]:list-decimal [&_ol]:space-y-1.5 [&_ol]:pl-5 [&_strong]:text-navy-900 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}

/** Discreet editorial note on legal pages. */
export function LegalReviewNote({ className }: { className?: string }) {
  return (
    <aside
      className={cn(
        'mt-6 flex gap-3 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-xs text-gray-600',
        className,
      )}
    >
      <Scale className="mt-0.5 size-4 shrink-0 text-gray-400" aria-hidden />
      <p>
        <span className="font-semibold text-navy-800">Editorial note:</span> This policy must be
        reviewed by qualified legal counsel before launch.
      </p>
    </aside>
  );
}

/** "Last updated" line. */
export function Updated({ date }: { date: string }) {
  return <p className="mt-3 text-xs text-gray-500">Last updated: {date}</p>;
}

/** A small key-value card (used for officer and entity details). */
export function DetailList({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 rounded-2xl border border-gray-100 bg-white p-5 sm:grid-cols-2">
      {items.map((i) => (
        <div key={i.label}>
          <dt className="text-xs font-semibold tracking-wide text-gray-500 uppercase">{i.label}</dt>
          <dd className="mt-0.5 text-sm font-semibold break-words text-navy-900">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}
