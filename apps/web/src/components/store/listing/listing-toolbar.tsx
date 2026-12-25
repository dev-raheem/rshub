'use client';

import type { SearchFacets } from '@rshub/shared';
import { ArrowDownUp, SlidersHorizontal, X } from 'lucide-react';
import { useId, useState } from 'react';
import { Sheet } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { activeChips, clearFilters, hasFilters, listingHref, SORT_OPTIONS, updateParams, type ListingParams, type ListingSort } from '../lib/listing-params';
import { FilterPanel } from './filter-panel';
import { useListingNav } from './listing-nav';

interface ToolbarProps {
  basePath: string;
  params: ListingParams;
  facets: SearchFacets;
  total: number;
  hide?: { category?: boolean; brand?: boolean };
}

export function SortSelect({ basePath, params }: { basePath: string; params: ListingParams }) {
  const { navigate } = useListingNav();
  const id = useId();
  const options = params.q ? SORT_OPTIONS : SORT_OPTIONS.filter((o) => o.value !== 'relevance');
  return (
    <div className="hidden items-center gap-2 lg:flex">
      <label htmlFor={id} className="text-sm whitespace-nowrap text-gray-500">
        Sort by
      </label>
      <select
        id={id}
        value={params.sort}
        onChange={(e) => navigate(listingHref(basePath, updateParams(params, { sort: e.target.value as ListingSort })))}
        className="h-10 rounded-xl border border-gray-200 bg-white pr-8 pl-3 text-sm font-semibold text-navy-900 focus:border-brand-600 focus:ring-4 focus:ring-brand-100 focus:outline-none"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Mobile: Sort and Filter buttons that open bottom/side sheets. */
export function MobileListingBar({ basePath, params, facets, total, hide }: ToolbarProps) {
  const { navigate, pending } = useListingNav();
  const [sortOpen, setSortOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const count = activeChips(params).length;
  const options = params.q ? SORT_OPTIONS : SORT_OPTIONS.filter((o) => o.value !== 'relevance');
  const sortLabel = SORT_OPTIONS.find((o) => o.value === params.sort)?.label ?? 'Sort';

  return (
    <div className="-mx-4 grid grid-cols-2 border-y border-gray-100 bg-white sm:-mx-6 lg:hidden">
      <Sheet
        open={sortOpen}
        onOpenChange={setSortOpen}
        side="right"
        title="Sort by"
        trigger={
          <button type="button" className="flex h-12 items-center justify-center gap-2 border-r border-gray-100 text-sm font-semibold text-navy-900">
            <ArrowDownUp className="size-4 text-gray-500" aria-hidden />
            <span className="truncate">{sortLabel}</span>
          </button>
        }
      >
        <ul role="radiogroup" aria-label="Sort by" className="-mx-2">
          {options.map((o) => (
            <li key={o.value}>
              <button
                type="button"
                role="radio"
                aria-checked={params.sort === o.value}
                onClick={() => {
                  setSortOpen(false);
                  navigate(listingHref(basePath, updateParams(params, { sort: o.value })));
                }}
                className={cn(
                  'flex h-12 w-full items-center justify-between rounded-xl px-3 text-left text-sm',
                  params.sort === o.value ? 'bg-brand-50 font-semibold text-brand-700' : 'text-navy-800 hover:bg-gray-50',
                )}
              >
                {o.label}
                {params.sort === o.value && <span className="size-2 rounded-full bg-brand-600" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
      <Sheet
        open={filterOpen}
        onOpenChange={setFilterOpen}
        side="right"
        title="Filters"
        trigger={
          <button type="button" className="flex h-12 items-center justify-center gap-2 text-sm font-semibold text-navy-900">
            <SlidersHorizontal className="size-4 text-gray-500" aria-hidden />
            Filter
            {count > 0 && <span className="rounded-full bg-brand-600 px-1.5 text-xs text-white">{count}</span>}
          </button>
        }
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!hasFilters(params)}
              onClick={() => navigate(listingHref(basePath, clearFilters(params)))}
              className="h-11 flex-1 rounded-xl border border-gray-300 text-sm font-semibold text-navy-900 disabled:opacity-40"
            >
              Clear all
            </button>
            <button type="button" onClick={() => setFilterOpen(false)} className="h-11 flex-[2] rounded-xl bg-brand-600 text-sm font-semibold text-white">
              {pending ? 'Updating…' : `Show ${total.toLocaleString('en-IN')} result${total === 1 ? '' : 's'}`}
            </button>
          </div>
        }
      >
        <FilterPanel basePath={basePath} params={params} facets={facets} hide={hide} />
      </Sheet>
    </div>
  );
}

/** Removable chips for every active filter, plus "Clear all". */
export function ActiveFilterChips({ basePath, params, facets }: { basePath: string; params: ListingParams; facets: SearchFacets }) {
  const { navigate } = useListingNav();
  const chips = activeChips(params, {
    categories: new Map(facets.categories.map((c) => [c.slug, c.name])),
    brands: new Map(facets.brands.map((b) => [b.slug, b.name])),
  });
  if (!chips.length) return null;
  return (
    <ul className="flex flex-wrap items-center gap-2" aria-label="Active filters">
      {chips.map((c) => (
        <li key={c.key}>
          <button
            type="button"
            onClick={() => navigate(listingHref(basePath, c.next))}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-brand-100 bg-brand-50 pr-2 pl-3 text-xs font-semibold text-brand-800 transition-colors hover:border-brand-300"
            aria-label={`Remove filter ${c.label}`}
          >
            {c.label}
            <X className="size-3.5" aria-hidden />
          </button>
        </li>
      ))}
      <li>
        <button type="button" onClick={() => navigate(listingHref(basePath, clearFilters(params)))} className="h-8 px-2 text-xs font-semibold text-brand-600 hover:underline">
          Clear all
        </button>
      </li>
    </ul>
  );
}
