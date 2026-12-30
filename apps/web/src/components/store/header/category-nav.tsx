'use client';

import type { CategoryNode } from '@rshub/shared';
import { ChevronDown, ChevronRight, LayoutGrid } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { SmartImage } from '@/components/ui/smart-image';
import { cn } from '@/lib/utils';
import { categoryHref, ROUTES } from '../lib/routes';

/**
 * Desktop category bar with an accessible mega-menu: opens on hover (with intent delay), on click
 * and on keyboard (Enter/Space/ArrowDown); Escape closes and returns focus to the trigger.
 */
export function CategoryNav({ categories }: { categories: CategoryNode[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const id = open;
        setOpen(null);
        navRef.current?.querySelector<HTMLButtonElement>(`[data-cat-trigger="${id}"]`)?.focus();
      }
    };
    const onDoc = (e: MouseEvent) => {
      if (!navRef.current?.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDoc);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDoc);
    };
  }, [open]);

  const schedule = (id: string | null, ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(id), ms);
  };

  if (categories.length === 0) return null;
  const active = categories.find((c) => c.id === open);

  return (
    <nav
      ref={navRef}
      aria-label="Shop by category"
      className="relative hidden border-t border-gray-100 bg-white lg:block"
      onMouseLeave={() => schedule(null, 150)}
      onClickCapture={(e) => {
        // close the mega-menu once a link is followed
        if ((e.target as HTMLElement).closest('a')) setOpen(null);
      }}
    >
      <div className="container-page">
        <ul className="no-scrollbar flex items-center gap-0.5 overflow-x-auto">
          <li>
            <Link
              prefetch={false}
              href={ROUTES.categories}
              className="flex h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold whitespace-nowrap text-brand-700 hover:bg-brand-50"
            >
              <LayoutGrid className="size-4" aria-hidden />
              All categories
            </Link>
          </li>
          {categories.map((c) =>
            c.children.length ? (
              <li key={c.id} onMouseEnter={() => schedule(c.id, open ? 0 : 120)}>
                <button
                  type="button"
                  data-cat-trigger={c.id}
                  aria-expanded={open === c.id}
                  aria-controls="rshub-mega-menu"
                  onClick={() => setOpen((o) => (o === c.id ? null : c.id))}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setOpen(c.id);
                      requestAnimationFrame(() => document.querySelector<HTMLAnchorElement>('#rshub-mega-menu a')?.focus());
                    }
                  }}
                  className={cn(
                    'flex h-11 items-center gap-1 rounded-lg px-3 text-sm font-medium whitespace-nowrap text-navy-800 transition-colors hover:text-brand-700',
                    open === c.id && 'text-brand-700',
                  )}
                >
                  {c.name}
                  <ChevronDown className={cn('size-3.5 text-gray-400 transition-transform', open === c.id && 'rotate-180 text-brand-600')} aria-hidden />
                </button>
              </li>
            ) : (
              <li key={c.id} onMouseEnter={() => schedule(null, 120)}>
                <Link
                  prefetch={false}
                  href={categoryHref(c.slug)}
                  className="flex h-11 items-center rounded-lg px-3 text-sm font-medium whitespace-nowrap text-navy-800 transition-colors hover:text-brand-700"
                >
                  {c.name}
                </Link>
              </li>
            ),
          )}
        </ul>
      </div>

      {active && (
        <div
          id="rshub-mega-menu"
          onMouseEnter={() => schedule(active.id, 0)}
          className="absolute inset-x-0 top-full z-40 border-t border-gray-100 bg-white shadow-pop animate-fade-in"
        >
          <div className="container-page grid grid-cols-[1fr_260px] gap-8 py-7">
            <div>
              <div className="mb-4 flex items-baseline justify-between">
                <p className="font-display text-lg font-extrabold text-navy-900">{active.name}</p>
                <Link prefetch={false} href={categoryHref(active.slug)} className="flex items-center gap-1 text-sm font-semibold text-brand-600 hover:underline">
                  Shop all {active.name} <ChevronRight className="size-4" aria-hidden />
                </Link>
              </div>
              <ul className="grid grid-cols-3 gap-x-8 gap-y-5 xl:grid-cols-4">
                {active.children.map((child) => (
                  <li key={child.id}>
                    <Link prefetch={false} href={categoryHref(child.slug)} className="group flex items-center gap-3 rounded-xl p-1.5 hover:bg-gray-50">
                      <span className="relative size-11 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-brand-50 to-accent-50">
                        {child.imageUrl ? (
                          <SmartImage src={child.imageUrl} alt="" fill sizes="44px" className="object-cover" />
                        ) : (
                          <span className="flex size-full items-center justify-center font-display text-sm font-extrabold text-brand-600">{child.name.slice(0, 1)}</span>
                        )}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-navy-900 group-hover:text-brand-700">{child.name}</span>
                        {typeof child.productCount === 'number' && child.productCount > 0 && (
                          <span className="block text-xs text-gray-500">{child.productCount.toLocaleString('en-IN')} products</span>
                        )}
                      </span>
                    </Link>
                    {child.children.length > 0 && (
                      <ul className="mt-1.5 space-y-1 pl-[3.75rem]">
                        {child.children.slice(0, 6).map((g) => (
                          <li key={g.id}>
                            <Link prefetch={false} href={categoryHref(g.slug)} className="text-sm text-gray-600 hover:text-brand-700">
                              {g.name}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </div>
            <Link
              prefetch={false}
              href={categoryHref(active.slug)}
              className="relative flex min-h-44 flex-col justify-end overflow-hidden rounded-2xl bg-navy-900 p-5 text-white"
            >
              {active.imageUrl && <SmartImage src={active.imageUrl} alt="" fill sizes="260px" className="object-cover opacity-60" />}
              <span className="absolute inset-0 bg-gradient-to-t from-navy-950/90 via-navy-900/40 to-transparent" aria-hidden />
              <span className="relative text-xs font-semibold tracking-wider text-accent-300 uppercase">Explore</span>
              <span className="relative mt-1 font-display text-xl font-extrabold">{active.name}</span>
              {typeof active.productCount === 'number' && active.productCount > 0 && (
                <span className="relative mt-0.5 text-sm text-gray-300">{active.productCount.toLocaleString('en-IN')} products</span>
              )}
            </Link>
          </div>
        </div>
      )}
    </nav>
  );
}
