'use client';

import type { BrandSummary } from '@rshub/shared';
import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Input, Select } from '@/components/ui/input';
import { SmartImage } from '@/components/ui/smart-image';
import { Spinner } from '@/components/ui/spinner';
import { api } from '@/lib/api';
import { cn, formatINR } from '@/lib/utils';
import { ak } from '../hooks/use-admin';
import { asItems } from '../lib/list';
import type { AdminSellerListItem, ManagedProductListItem, PublicCategoryNode } from '../lib/types';

export interface FlatCategoryOption {
  id: string;
  slug: string;
  name: string;
  level: number;
  parentId: string | null;
}

function flatten(nodes: PublicCategoryNode[], level = 0, out: FlatCategoryOption[] = []): FlatCategoryOption[] {
  for (const n of nodes) {
    out.push({ id: n.id, slug: n.slug, name: n.name, level, parentId: n.parentId });
    if (n.children?.length) flatten(n.children, level + 1, out);
  }
  return out;
}

/** Public category tree (any staff member can read it), flattened in tree order. */
export function useCategoryOptions() {
  return useQuery({
    queryKey: ak('category-options'),
    queryFn: () => api<PublicCategoryNode[]>('/categories').then((t) => flatten(t)),
    staleTime: 5 * 60_000,
  });
}

/** Public brand list for pickers. */
export function useBrandOptions() {
  return useQuery({ queryKey: ak('brand-options'), queryFn: () => api<BrandSummary[]>('/brands'), staleTime: 5 * 60_000 });
}

/** Sellers for filters/pickers (first 100, newest first). */
export function useSellerOptions(enabled = true) {
  return useQuery({
    queryKey: ak('seller-options'),
    queryFn: () => api<{ items: AdminSellerListItem[] }>('/admin/sellers', { query: { pageSize: 100 } }).then((r) => asItems(r)),
    staleTime: 5 * 60_000,
    enabled,
  });
}

export function CategorySelect({
  value,
  onChange,
  by = 'id',
  id,
  placeholder = 'Select a category',
  exclude,
  invalid,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  by?: 'id' | 'slug';
  id?: string;
  placeholder?: string;
  exclude?: Set<string>;
  invalid?: boolean;
  className?: string;
}) {
  const q = useCategoryOptions();
  return (
    <Select id={id} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid} disabled={q.isLoading} className={className}>
      <option value="">{q.isLoading ? 'Loading categories…' : placeholder}</option>
      {(q.data ?? [])
        .filter((c) => !exclude?.has(c.id))
        .map((c) => (
          <option key={c.id} value={by === 'id' ? c.id : c.slug}>
            {`${'\u00a0\u00a0'.repeat(c.level)}${c.level ? '└ ' : ''}${c.name}`}
          </option>
        ))}
    </Select>
  );
}

export function SellerSelect({ value, onChange, id, placeholder = 'Select a seller', className }: { value: string; onChange: (v: string) => void; id?: string; placeholder?: string; className?: string }) {
  const q = useSellerOptions();
  return (
    <Select id={id} value={value} onChange={(e) => onChange(e.target.value)} disabled={q.isLoading} className={className}>
      <option value="">{q.isLoading ? 'Loading sellers…' : placeholder}</option>
      {(q.data ?? []).map((s) => (
        <option key={s.id} value={s.id}>
          {s.storeName} ({s.status.toLowerCase().replace('_', ' ')})
        </option>
      ))}
    </Select>
  );
}

/** Multi-select chips over a known list (categories / brands). */
export function MultiChipSelect({ options, value, onChange, label, max = 24 }: { options: { id: string; name: string }[]; value: string[]; onChange: (v: string[]) => void; label: string; max?: number }) {
  const [filter, setFilter] = useState('');
  const shown = options.filter((o) => o.name.toLowerCase().includes(filter.toLowerCase())).slice(0, 60);
  const selected = new Set(value);
  return (
    <div>
      <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={`Filter ${label.toLowerCase()}…`} aria-label={`Filter ${label}`} className="h-9" />
      <div className="mt-2 flex max-h-44 flex-wrap gap-1.5 overflow-y-auto">
        {shown.map((o) => {
          const on = selected.has(o.id);
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={on}
              disabled={!on && value.length >= max}
              onClick={() => onChange(on ? value.filter((v) => v !== o.id) : [...value, o.id])}
              className={cn(
                'rounded-full border px-3 py-1 text-xs font-semibold transition-colors disabled:opacity-40',
                on ? 'border-brand-600 bg-brand-600 text-white' : 'border-gray-300 bg-white text-navy-800 hover:border-brand-600',
              )}
            >
              {o.name}
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-xs text-gray-500">{value.length ? `${value.length} selected` : 'None selected (uses the automatic default)'}</p>
    </div>
  );
}

/** Product search + ordered selection (homepage sections). */
export function ProductPicker({ value, onChange, max = 24 }: { value: string[]; onChange: (ids: string[]) => void; max?: number }) {
  const [q, setQ] = useState('');
  const search = useQuery({
    queryKey: ak('product-picker', q),
    queryFn: () => api<{ items: ManagedProductListItem[] }>('/admin/products', { query: { q: q || undefined, status: 'ACTIVE', pageSize: 12 } }).then((r) => asItems(r)),
    staleTime: 30_000,
  });
  const chosen = useQuery({
    queryKey: ak('product-picker-chosen', value),
    queryFn: () => api<{ id: string; title: string; images?: { url: string }[]; imageUrl?: string | null }[]>('/products/by-ids', { query: { ids: value.join(',') } }),
    enabled: value.length > 0,
    staleTime: 60_000,
  });
  const titles = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of search.data ?? []) m.set(p.id, p.title);
    for (const p of Array.isArray(chosen.data) ? chosen.data : []) m.set(p.id, p.title);
    return m;
  }, [search.data, chosen.data]);
  return (
    <div className="space-y-3">
      {value.length > 0 && (
        <ol className="space-y-1.5">
          {value.map((id, i) => (
            <li key={id} className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-1.5 text-sm">
              <span className="w-5 text-xs font-semibold text-gray-400 tabular-nums">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-navy-900">{titles.get(id) ?? id}</span>
              <button type="button" onClick={() => onChange(value.filter((v) => v !== id))} className="rounded p-1 text-gray-400 hover:text-danger-500" aria-label={`Remove ${titles.get(id) ?? 'product'}`}>
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ol>
      )}
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search active products…" aria-label="Search products" leftIcon={<Search className="size-4" />} className="h-10" />
      <div className="max-h-60 overflow-y-auto rounded-xl border border-gray-100">
        {search.isLoading ? (
          <div className="flex justify-center p-4 text-brand-600">
            <Spinner />
          </div>
        ) : (search.data ?? []).length === 0 ? (
          <p className="p-4 text-center text-sm text-gray-500">No active products match.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {(search.data ?? []).map((p) => {
              const on = value.includes(p.id);
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    disabled={!on && value.length >= max}
                    onClick={() => onChange(on ? value.filter((v) => v !== p.id) : [...value, p.id])}
                    className={cn('flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-gray-50 disabled:opacity-40', on && 'bg-brand-50')}
                    aria-pressed={on}
                  >
                    <span className="relative size-9 shrink-0 overflow-hidden rounded-lg bg-gray-50">
                      <SmartImage src={p.imageUrl} alt="" fill sizes="36px" className="object-contain" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-navy-900">{p.title}</span>
                      <span className="text-xs text-gray-500">
                        {p.seller.storeName} · {formatINR(p.minPricePaise)}
                      </span>
                    </span>
                    <span className={cn('text-xs font-semibold', on ? 'text-brand-700' : 'text-gray-400')}>{on ? 'Selected' : 'Add'}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
