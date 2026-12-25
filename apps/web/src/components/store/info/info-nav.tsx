'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import { INFO_LINKS } from './info-links';

/** Side navigation between help and policy pages (horizontal scroller on mobile). */
export function InfoNav() {
  const pathname = usePathname();
  const ref = useRef<HTMLElement>(null);
  // on the mobile scroller, bring the current page's link into view
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('[aria-current="page"]');
    const scroller = ref.current?.parentElement;
    if (el && scroller && scroller.scrollWidth > scroller.clientWidth) {
      scroller.scrollLeft = el.offsetLeft - (scroller.clientWidth - el.offsetWidth) / 2;
    }
  }, [pathname]);
  return (
    <nav ref={ref} aria-label="Help and policies" className="flex w-max gap-1 lg:block lg:w-auto">
      {INFO_LINKS.map((group) => (
        <div key={group.title} className="contents lg:mb-5 lg:block">
          <p className="hidden px-3 pb-1.5 text-xs font-bold tracking-wide text-gray-400 uppercase lg:block">
            {group.title}
          </p>
          <ul className="contents lg:block lg:space-y-0.5">
            {group.links.map((l) => {
              const active = pathname === l.href;
              return (
                <li key={l.href} className="shrink-0 lg:block">
                  <Link
                    href={l.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'block rounded-lg px-3 py-2 text-sm font-semibold whitespace-nowrap transition-colors',
                      active
                        ? 'bg-brand-50 text-brand-700'
                        : 'text-navy-800 hover:bg-gray-50 hover:text-brand-700',
                    )}
                  >
                    {l.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
