'use client';

import { Search, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Input, Select } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useUrlState } from '../hooks/use-url-state';
import { activeFilterCount } from '../lib/url-state';

/** Debounced search box bound to a URL param. */
export function SearchFilter({ param = 'q', placeholder = 'Search…', className }: { param?: string; placeholder?: string; className?: string }) {
  const { get, set } = useUrlState();
  const urlValue = get(param);
  const [value, setValue] = useState(urlValue);
  const [prev, setPrev] = useState(urlValue);
  // keep the box in sync when the URL changes elsewhere (clear filters, back button)
  if (urlValue !== prev) {
    setPrev(urlValue);
    if (value.trim() !== urlValue) setValue(urlValue);
  }
  useEffect(() => {
    if (value.trim() === urlValue) return;
    const t = setTimeout(() => {
      set({ [param]: value.trim() || null });
    }, 350);
    return () => clearTimeout(t);
  }, [value, urlValue, param, set]);
  return (
    <div className={cn('relative min-w-0 flex-1 sm:max-w-xs', className)}>
      <Input
        type="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        leftIcon={<Search className="size-4" />}
        className="h-10"
      />
    </div>
  );
}

/** Select bound to a URL param ('' = all). */
export function SelectFilter({ param, label, options, allLabel = 'All', className }: { param: string; label: string; options: { value: string; label: string }[]; allLabel?: string; className?: string }) {
  const { get, set } = useUrlState();
  return (
    <Select aria-label={label} value={get(param)} onChange={(e) => set({ [param]: e.target.value || null })} className={cn('h-10 w-auto min-w-36', className)}>
      <option value="">{`${label}: ${allLabel}`}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Select>
  );
}

/** From/to date inputs bound to URL params (YYYY-MM-DD). */
export function DateRangeFilter({ fromParam = 'from', toParam = 'to' }: { fromParam?: string; toParam?: string }) {
  const { get, set } = useUrlState();
  return (
    <div className="flex items-center gap-1.5">
      <input
        type="date"
        aria-label="From date"
        value={get(fromParam)}
        max={get(toParam) || undefined}
        onChange={(e) => set({ [fromParam]: e.target.value || null })}
        className="h-10 rounded-xl border border-gray-300 bg-white px-3 text-sm text-navy-900 focus:border-brand-600 focus:ring-4 focus:ring-brand-100 focus:outline-none"
      />
      <span className="text-xs text-gray-400">to</span>
      <input
        type="date"
        aria-label="To date"
        value={get(toParam)}
        min={get(fromParam) || undefined}
        onChange={(e) => set({ [toParam]: e.target.value || null })}
        className="h-10 rounded-xl border border-gray-300 bg-white px-3 text-sm text-navy-900 focus:border-brand-600 focus:ring-4 focus:ring-brand-100 focus:outline-none"
      />
    </div>
  );
}

/** Row of filters with a "Clear" action when any of `keys` is set. */
export function FilterBar({ children, keys, className }: { children: ReactNode; keys: string[]; className?: string }) {
  const { sp, set } = useUrlState();
  const count = activeFilterCount(sp, keys);
  return (
    <div className={cn('mb-4 flex flex-wrap items-center gap-2', className)} role="search">
      {children}
      {count > 0 && (
        <button
          type="button"
          onClick={() => set(Object.fromEntries(keys.map((k) => [k, null])))}
          className="inline-flex h-10 items-center gap-1 rounded-xl px-3 text-sm font-semibold text-gray-500 hover:bg-gray-100 hover:text-navy-900"
        >
          <X className="size-4" aria-hidden />
          Clear ({count})
        </button>
      )}
    </div>
  );
}

/** Pill tabs bound to a URL param (status tabs). */
export function TabFilter({ param, options, className }: { param: string; options: { value: string; label: string; count?: number }[]; className?: string }) {
  const { get, set } = useUrlState();
  const current = get(param);
  return (
    <div role="tablist" aria-label="Filter by status" className={cn('no-scrollbar mb-4 flex gap-1 overflow-x-auto rounded-xl bg-gray-100 p-1', className)}>
      {options.map((o) => {
        const active = current === o.value;
        return (
          <button
            key={o.value || 'all'}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => set({ [param]: o.value || null })}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold whitespace-nowrap transition-colors',
              active ? 'bg-white text-navy-900 shadow-sm' : 'text-gray-500 hover:text-navy-900',
            )}
          >
            {o.label}
            {o.count != null && <span className={cn('rounded-full px-1.5 text-xs', active ? 'bg-brand-50 text-brand-700' : 'bg-gray-200 text-gray-600')}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
