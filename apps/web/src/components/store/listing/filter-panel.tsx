'use client';

import type { SearchFacets } from '@rshub/shared';
import { Check, ChevronDown, Search, Star } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import {
  DISCOUNT_OPTIONS,
  listingHref,
  paiseToRupeesInput,
  RATING_OPTIONS,
  rupeeLabel,
  rupeesInputToPaise,
  toggleListValue,
  updateParams,
  type ListingParams,
} from '../lib/listing-params';
import { isLightColor, swatchColor } from '../lib/swatch';
import { useListingNav } from './listing-nav';

export interface FilterPanelProps {
  basePath: string;
  params: ListingParams;
  facets: SearchFacets;
  /** filters fixed by the route (hidden in the panel) */
  hide?: { category?: boolean; brand?: boolean };
}

function Section({ title, children, defaultOpen = true }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div className="border-b border-gray-100 py-4 last:border-0">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center justify-between text-left text-sm font-bold text-navy-900"
        >
          {title}
          <ChevronDown className={cn('size-4 text-gray-400 transition-transform', open && 'rotate-180')} aria-hidden />
        </button>
      </h3>
      {open && (
        <div id={id} className="mt-3">
          {children}
        </div>
      )}
    </div>
  );
}

function CheckRow({ checked, onChange, label, count, swatch }: { checked: boolean; onChange: () => void; label: ReactNode; count?: number; swatch?: ReactNode }) {
  return (
    <label className="group flex cursor-pointer items-center gap-2.5 rounded-lg py-1.5 text-sm text-navy-800">
      <input type="checkbox" checked={checked} onChange={onChange} className="peer sr-only" />
      <span
        className={cn(
          'flex size-[18px] shrink-0 items-center justify-center rounded-md border transition-colors peer-focus-visible:ring-4 peer-focus-visible:ring-brand-100',
          checked ? 'border-brand-600 bg-brand-600 text-white' : 'border-gray-300 bg-white group-hover:border-brand-400',
        )}
        aria-hidden
      >
        {checked && <Check className="size-3.5" strokeWidth={3} />}
      </span>
      {swatch}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {typeof count === 'number' && <span className="text-xs text-gray-400 tabular-nums">{count.toLocaleString('en-IN')}</span>}
    </label>
  );
}

function RadioRow({ name, checked, onChange, label }: { name: string; checked: boolean; onChange: () => void; label: ReactNode }) {
  return (
    <label className="group flex cursor-pointer items-center gap-2.5 py-1.5 text-sm text-navy-800">
      <input type="radio" name={name} checked={checked} onChange={onChange} className="peer sr-only" />
      <span
        className={cn(
          'flex size-[18px] shrink-0 items-center justify-center rounded-full border transition-colors peer-focus-visible:ring-4 peer-focus-visible:ring-brand-100',
          checked ? 'border-brand-600' : 'border-gray-300 group-hover:border-brand-400',
        )}
        aria-hidden
      >
        {checked && <span className="size-2.5 rounded-full bg-brand-600" />}
      </span>
      <span className="flex items-center gap-1">{label}</span>
    </label>
  );
}

function PriceFilter({ params, facets, apply }: { params: ListingParams; facets: SearchFacets; apply: (min: number | null, max: number | null) => void }) {
  const [min, setMin] = useState(paiseToRupeesInput(params.minPrice));
  const [max, setMax] = useState(paiseToRupeesInput(params.maxPrice));
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  // re-sync the inputs when the URL changes (chip removed, back button)
  const key = `${params.minPrice}-${params.maxPrice}`;
  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) {
    setLastKey(key);
    setMin(paiseToRupeesInput(params.minPrice));
    setMax(paiseToRupeesInput(params.maxPrice));
    setError(null);
  }
  const range = facets.price;
  const submit = () => {
    const a = rupeesInputToPaise(min);
    const b = rupeesInputToPaise(max);
    if (Number.isNaN(a) || Number.isNaN(b)) return setError('Enter amounts in rupees, e.g. 1499');
    if (a !== null && b !== null && b < a) return setError('Maximum must be more than minimum');
    setError(null);
    apply(a, b);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <label htmlFor={`${id}-min`} className="sr-only">
            Minimum price in rupees
          </label>
          <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-sm text-gray-400">₹</span>
          <input
            id={`${id}-min`}
            inputMode="decimal"
            value={min}
            onChange={(e) => setMin(e.target.value)}
            placeholder={range.minPaise > 0 ? paiseToRupeesInput(Math.floor(range.minPaise / 100) * 100) : 'Min'}
            className="h-10 w-full rounded-lg border border-gray-300 pr-2 pl-6 text-sm focus:border-brand-600 focus:ring-4 focus:ring-brand-100 focus:outline-none"
          />
        </div>
        <span className="text-gray-400" aria-hidden>
          –
        </span>
        <div className="relative flex-1">
          <label htmlFor={`${id}-max`} className="sr-only">
            Maximum price in rupees
          </label>
          <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-sm text-gray-400">₹</span>
          <input
            id={`${id}-max`}
            inputMode="decimal"
            value={max}
            onChange={(e) => setMax(e.target.value)}
            placeholder={range.maxPaise > 0 ? paiseToRupeesInput(Math.ceil(range.maxPaise / 100) * 100) : 'Max'}
            className="h-10 w-full rounded-lg border border-gray-300 pr-2 pl-6 text-sm focus:border-brand-600 focus:ring-4 focus:ring-brand-100 focus:outline-none"
          />
        </div>
        <button type="submit" className="h-10 shrink-0 rounded-lg bg-navy-900 px-3 text-sm font-semibold text-white hover:bg-navy-800">
          Go
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-1.5 text-xs font-medium text-danger-500">
          {error}
        </p>
      ) : (
        range.maxPaise > 0 && (
          <p className="mt-1.5 text-xs text-gray-500">
            Prices from {rupeeLabel(range.minPaise)} to {rupeeLabel(range.maxPaise)}
          </p>
        )
      )}
    </form>
  );
}

function BrandFilter({ params, facets, toggle }: { params: ListingParams; facets: SearchFacets; toggle: (slug: string) => void }) {
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const id = useId();
  const selected = new Set(params.brand);
  const brands = facets.brands.filter((b) => !q || b.name.toLowerCase().includes(q.toLowerCase()));
  // keep selected brands visible even when outside the facet list
  const missing = params.brand.filter((s) => !facets.brands.some((b) => b.slug === s));
  const shown = all || q ? brands : brands.slice(0, 8);
  return (
    <div>
      {facets.brands.length > 8 && (
        <div className="relative mb-2">
          <label htmlFor={id} className="sr-only">
            Search brands
          </label>
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-gray-400" aria-hidden />
          <input
            id={id}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search brands"
            className="h-9 w-full rounded-lg border border-gray-200 bg-gray-50 pr-2 pl-8 text-sm focus:border-brand-600 focus:bg-white focus:ring-4 focus:ring-brand-100 focus:outline-none"
          />
        </div>
      )}
      <div className="max-h-72 overflow-y-auto pr-1">
        {missing.map((s) => (
          <CheckRow key={s} checked onChange={() => toggle(s)} label={s} />
        ))}
        {shown.map((b) => (
          <CheckRow key={b.slug} checked={selected.has(b.slug)} onChange={() => toggle(b.slug)} label={b.name} count={b.count} />
        ))}
        {q && brands.length === 0 && <p className="py-1.5 text-sm text-gray-500">No brands match “{q}”.</p>}
      </div>
      {!q && facets.brands.length > 8 && (
        <button type="button" onClick={() => setAll((a) => !a)} className="mt-1 text-sm font-semibold text-brand-600 hover:underline">
          {all ? 'Show fewer' : `Show all ${facets.brands.length}`}
        </button>
      )}
    </div>
  );
}

/** All listing filters. Every change navigates to a new URL (resetting to page 1). */
export function FilterPanel({ basePath, params, facets, hide = {} }: FilterPanelProps) {
  const { navigate } = useListingNav();
  const go = (next: ListingParams) => navigate(listingHref(basePath, next));
  const colorSet = new Set(params.color.map((c) => c.toLowerCase()));
  const sizeSet = new Set(params.size.map((s) => s.toLowerCase()));

  return (
    <div>
      {!hide.category && facets.categories.length > 0 && (
        <Section title="Category">
          <div className="max-h-64 space-y-0.5 overflow-y-auto pr-1">
            {params.category && !facets.categories.some((c) => c.slug === params.category) && (
              <RadioRow name="category" checked onChange={() => undefined} label={params.category} />
            )}
            {facets.categories.map((c) => (
              <RadioRow
                key={c.slug}
                name="category"
                checked={params.category === c.slug}
                onChange={() => go(updateParams(params, { category: c.slug }))}
                label={
                  <>
                    {c.name} <span className="text-xs text-gray-400">({c.count.toLocaleString('en-IN')})</span>
                  </>
                }
              />
            ))}
          </div>
          {params.category && (
            <button type="button" onClick={() => go(updateParams(params, { category: '' }))} className="mt-2 text-sm font-semibold text-brand-600 hover:underline">
              All categories
            </button>
          )}
        </Section>
      )}

      {!hide.brand && (facets.brands.length > 0 || params.brand.length > 0) && (
        <Section title="Brand">
          <BrandFilter params={params} facets={facets} toggle={(slug) => go(toggleListValue(params, 'brand', slug))} />
        </Section>
      )}

      <Section title="Price">
        <PriceFilter params={params} facets={facets} apply={(minPrice, maxPrice) => go(updateParams(params, { minPrice, maxPrice }))} />
      </Section>

      <Section title="Customer rating">
        {RATING_OPTIONS.map((r) => (
          <RadioRow
            key={r}
            name="rating"
            checked={params.rating === r}
            onChange={() => go(updateParams(params, { rating: r }))}
            label={
              <>
                {r}
                <Star className="size-3.5 fill-amber-400 text-amber-400" aria-hidden />& above
              </>
            }
          />
        ))}
        {params.rating !== null && (
          <button type="button" onClick={() => go(updateParams(params, { rating: null }))} className="mt-1 text-sm font-semibold text-brand-600 hover:underline">
            Clear rating
          </button>
        )}
      </Section>

      <Section title="Discount">
        {DISCOUNT_OPTIONS.map((d) => (
          <RadioRow key={d} name="discount" checked={params.discount === d} onChange={() => go(updateParams(params, { discount: d }))} label={`${d}% or more`} />
        ))}
        {params.discount !== null && (
          <button type="button" onClick={() => go(updateParams(params, { discount: null }))} className="mt-1 text-sm font-semibold text-brand-600 hover:underline">
            Clear discount
          </button>
        )}
      </Section>

      <Section title="Availability">
        <CheckRow checked={params.inStock} onChange={() => go(updateParams(params, { inStock: !params.inStock }))} label="In stock only" />
      </Section>

      {(facets.colors.length > 0 || params.color.length > 0) && (
        <Section title="Colour">
          <div className="max-h-64 overflow-y-auto pr-1">
            {facets.colors.map((c) => {
              const hex = swatchColor(c.value);
              return (
                <CheckRow
                  key={c.value}
                  checked={colorSet.has(c.value.toLowerCase())}
                  onChange={() => go(toggleListValue(params, 'color', c.value))}
                  label={c.value}
                  count={c.count}
                  swatch={
                    <span
                      className={cn('size-4 shrink-0 rounded-full', hex && isLightColor(hex) ? 'ring-1 ring-gray-300' : 'ring-1 ring-black/5', !hex && 'bg-gradient-to-br from-pink-300 via-amber-200 to-sky-300')}
                      style={hex ? { backgroundColor: hex } : undefined}
                      aria-hidden
                    />
                  }
                />
              );
            })}
          </div>
        </Section>
      )}

      {(facets.sizes.length > 0 || params.size.length > 0) && (
        <Section title="Size">
          <div className="flex flex-wrap gap-2">
            {facets.sizes.map((s) => {
              const on = sizeSet.has(s.value.toLowerCase());
              return (
                <button
                  key={s.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => go(toggleListValue(params, 'size', s.value))}
                  className={cn(
                    'h-9 min-w-11 rounded-lg border px-2.5 text-sm font-semibold transition-colors',
                    on ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-gray-200 text-navy-800 hover:border-brand-400',
                  )}
                  title={`${s.count} products`}
                >
                  {s.value}
                </button>
              );
            })}
          </div>
        </Section>
      )}
    </div>
  );
}
