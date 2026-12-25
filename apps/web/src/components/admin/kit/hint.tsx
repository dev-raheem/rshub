'use client';

import { Tooltip as T } from 'radix-ui';
import type { ReactNode } from 'react';

/** Tooltip explaining a disabled control. Wraps the child in a focusable span so it works when disabled. */
export function Hint({ content, children, side = 'top' }: { content: ReactNode | null | undefined; children: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  if (!content) return <>{children}</>;
  return (
    <T.Provider delayDuration={150}>
      <T.Root>
        <T.Trigger asChild>
          <span tabIndex={0} className="inline-flex rounded-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-100">
            {children}
          </span>
        </T.Trigger>
        <T.Portal>
          <T.Content side={side} sideOffset={6} className="z-[60] max-w-xs rounded-lg bg-navy-900 px-3 py-2 text-xs leading-relaxed text-white shadow-pop data-[state=delayed-open]:animate-fade-in">
            {content}
            <T.Arrow className="fill-navy-900" />
          </T.Content>
        </T.Portal>
      </T.Root>
    </T.Provider>
  );
}
