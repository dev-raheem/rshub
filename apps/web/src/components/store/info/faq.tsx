import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';

export interface FaqItem {
  q: string;
  a: ReactNode;
}

/** Accessible FAQ accordion built on native <details>/<summary> (keyboard and screen-reader friendly, no JS). */
export function FaqGroup({ id, title, items }: { id: string; title: string; items: FaqItem[] }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-32 pt-8">
      <h2 id={`${id}-h`} className="font-display text-lg font-extrabold text-navy-900 sm:text-xl">
        {title}
      </h2>
      <div className="mt-3 divide-y divide-gray-100 rounded-2xl border border-gray-100">
        {items.map((item) => (
          <details key={item.q} className="group px-4 [&_summary::-webkit-details-marker]:hidden">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-3 text-sm font-semibold text-navy-900 hover:text-brand-700">
              {item.q}
              <ChevronDown
                className="size-4 shrink-0 text-gray-400 transition-transform group-open:rotate-180"
                aria-hidden
              />
            </summary>
            <div className="pb-4 text-sm leading-relaxed text-gray-600 [&_a]:font-semibold [&_a]:text-brand-700 [&_a:hover]:underline">
              {item.a}
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}
