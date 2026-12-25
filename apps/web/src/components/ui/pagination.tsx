'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Page navigation; `hrefFor` renders links (SEO) else `onPage` buttons. */
export function Pagination({
  page,
  totalPages,
  onPage,
  hrefFor,
  className,
}: {
  page: number;
  totalPages: number;
  onPage?: (p: number) => void;
  hrefFor?: (p: number) => string;
  className?: string;
}) {
  if (totalPages <= 1) return null;
  const pages: (number | '…')[] = [];
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - page) <= 1) pages.push(p);
    else if (pages[pages.length - 1] !== '…') pages.push('…');
  }
  const item = (p: number, label: React.ReactNode, aria?: string, disabled?: boolean) => {
    const cls = cn(
      'flex h-9 min-w-9 items-center justify-center rounded-lg px-2 text-sm font-semibold transition-colors',
      p === page && typeof label === 'number' ? 'bg-brand-600 text-white' : 'text-navy-800 hover:bg-gray-100',
      disabled && 'pointer-events-none opacity-40',
    );
    return hrefFor && !disabled ? (
      <a key={`${aria ?? ''}${p}`} href={hrefFor(p)} className={cls} aria-label={aria} aria-current={p === page && typeof label === 'number' ? 'page' : undefined}>
        {label}
      </a>
    ) : (
      <button key={`${aria ?? ''}${p}`} type="button" className={cls} onClick={() => onPage?.(p)} disabled={disabled} aria-label={aria} aria-current={p === page && typeof label === 'number' ? 'page' : undefined}>
        {label}
      </button>
    );
  };
  return (
    <nav aria-label="Pagination" className={cn('flex items-center justify-center gap-1', className)}>
      {item(page - 1, <ChevronLeft className="size-4" />, 'Previous page', page <= 1)}
      {pages.map((p, i) => (p === '…' ? <span key={`e${i}`} className="px-1 text-gray-400">…</span> : item(p, p)))}
      {item(page + 1, <ChevronRight className="size-4" />, 'Next page', page >= totalPages)}
    </nav>
  );
}
