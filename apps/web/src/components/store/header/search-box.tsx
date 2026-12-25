'use client';

import { useQuery } from '@tanstack/react-query';
import { Clock, LayoutGrid, Search, Tag, X } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { SmartImage } from '@/components/ui/smart-image';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { recentSearches } from '../lib/local-lists';
import { brandHref, categoryHref, productHref, searchHref } from '../lib/routes';
import type { SearchSuggestions } from '../lib/types';

type Option =
  | { kind: 'recent'; id: string; label: string; href: string }
  | { kind: 'query'; id: string; label: string; href: string }
  | { kind: 'product'; id: string; label: string; href: string; imageUrl: string | null }
  | { kind: 'category'; id: string; label: string; href: string }
  | { kind: 'brand'; id: string; label: string; href: string };

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/**
 * Header search: a WAI-ARIA combobox with debounced autocomplete from GET /products/suggest
 * (products, categories, brands) and recent searches stored on this device.
 */
export function SearchBox({ className, autoFocus }: { className?: string; autoFocus?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const urlQ = pathname === '/search' ? (params.get('q') ?? '') : '';
  const [value, setValue] = useState(urlQ);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState<string[]>([]);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  // keep the box in sync when the URL query changes (e.g. back/forward)
  const [syncedQ, setSyncedQ] = useState(urlQ);
  if (urlQ !== syncedQ) {
    setSyncedQ(urlQ);
    setValue(urlQ);
  }

  const term = value.trim();
  const debounced = useDebounced(term, 180);
  const suggest = useQuery({
    queryKey: ['suggest', debounced.toLowerCase()],
    enabled: open && debounced.length >= 2,
    queryFn: ({ signal }) => api<SearchSuggestions>('/products/suggest', { query: { q: debounced.slice(0, 60) }, signal }),
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });

  const options = useMemo<Option[]>(() => {
    if (term.length < 2) return recent.map((r) => ({ kind: 'recent', id: `r-${r}`, label: r, href: searchHref(r) }));
    const s = suggest.data;
    const out: Option[] = [{ kind: 'query', id: 'q', label: term, href: searchHref(term) }];
    s?.products.forEach((p) => out.push({ kind: 'product', id: `p-${p.id}`, label: p.title, href: productHref(p.slug), imageUrl: p.imageUrl }));
    s?.categories.forEach((c) => out.push({ kind: 'category', id: `c-${c.slug}`, label: c.name, href: categoryHref(c.slug) }));
    s?.brands.forEach((b) => out.push({ kind: 'brand', id: `b-${b.slug}`, label: b.name, href: brandHref(b.slug) }));
    return out;
  }, [term, recent, suggest.data]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const openList = () => {
    setRecent(recentSearches.get());
    setOpen(true);
  };

  const go = (href: string, searchTerm?: string) => {
    if (searchTerm) recentSearches.add(searchTerm);
    setOpen(false);
    setActive(-1);
    inputRef.current?.blur();
    router.push(href);
  };

  const submit = () => {
    if (active >= 0 && options[active]) {
      const o = options[active]!;
      go(o.href, o.kind === 'recent' || o.kind === 'query' ? o.label : term || undefined);
      return;
    }
    if (!term) return;
    go(searchHref(term), term);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) openList();
      setActive((i) => (options.length ? (i + 1) % options.length : -1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (options.length ? (i <= 0 ? options.length - 1 : i - 1) : -1));
    } else if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        setOpen(false);
        setActive(-1);
      }
    }
  };

  const showList = open && (options.length > 0 || (term.length >= 2 && suggest.isFetching));
  const activeId = active >= 0 && options[active] ? `${listId}-${active}` : undefined;
  const groups: { title: string; kinds: Option['kind'][] }[] = [
    { title: 'Recent searches', kinds: ['recent'] },
    { title: '', kinds: ['query'] },
    { title: 'Products', kinds: ['product'] },
    { title: 'Categories', kinds: ['category'] },
    { title: 'Brands', kinds: ['brand'] },
  ];

  return (
    <div ref={wrapRef} className={cn('relative', className)}>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="relative"
      >
        <label htmlFor={`${listId}-input`} className="sr-only">
          Search products, brands and categories
        </label>
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-gray-400" aria-hidden />
        <input
          ref={inputRef}
          id={`${listId}-input`}
          type="search"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeId}
          autoComplete="off"
          autoFocus={autoFocus}
          enterKeyHint="search"
          maxLength={120}
          placeholder="Search for mobiles, shoes, groceries and more"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setActive(-1);
            if (!open) openList();
          }}
          onFocus={openList}
          onKeyDown={onKeyDown}
          className="h-11 w-full rounded-xl border border-gray-200 bg-gray-50 pr-24 pl-10 text-sm text-navy-900 transition-colors placeholder:text-gray-400 hover:border-gray-300 focus:border-brand-600 focus:bg-white focus:ring-4 focus:ring-brand-100 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              setValue('');
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="absolute top-1/2 right-[4.6rem] flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-gray-400 hover:bg-gray-200 hover:text-navy-900"
          >
            <X className="size-4" />
          </button>
        )}
        <button
          type="submit"
          className="absolute top-1 right-1 bottom-1 rounded-lg bg-brand-600 px-3.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
        >
          Search
        </button>
      </form>

      {showList && (
        <div className="absolute inset-x-0 top-full z-50 mt-2 max-h-[70vh] overflow-y-auto rounded-2xl border border-gray-100 bg-white p-2 shadow-pop animate-fade-in">
          <ul id={listId} role="listbox" aria-label="Search suggestions">
            {groups.map((g) => {
              const items = options.map((o, i) => ({ o, i })).filter(({ o }) => g.kinds.includes(o.kind));
              if (!items.length) return null;
              return (
                <li key={g.kinds.join()} role="presentation">
                  {g.title && (
                    <div className="flex items-center justify-between px-3 pt-2 pb-1">
                      <span className="text-[0.7rem] font-semibold tracking-wider text-gray-400 uppercase">{g.title}</span>
                      {g.kinds[0] === 'recent' && (
                        <button
                          type="button"
                          className="text-xs font-semibold text-brand-600 hover:underline"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            recentSearches.clear();
                            setRecent([]);
                          }}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  )}
                  <ul role="presentation">
                    {items.map(({ o, i }) => (
                      <li
                        key={o.id}
                        id={`${listId}-${i}`}
                        role="option"
                        aria-selected={i === active}
                        onMouseDown={(e) => e.preventDefault()}
                        onMouseEnter={() => setActive(i)}
                        onClick={() => go(o.href, o.kind === 'recent' || o.kind === 'query' ? o.label : undefined)}
                        className={cn(
                          'flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm text-navy-800',
                          i === active && 'bg-brand-50 text-brand-800',
                        )}
                      >
                        <OptionIcon option={o} />
                        <span className="min-w-0 flex-1 truncate">
                          {o.kind === 'query' ? (
                            <>
                              Search for <strong className="font-semibold">“{o.label}”</strong>
                            </>
                          ) : (
                            o.label
                          )}
                        </span>
                        {o.kind === 'category' && <span className="text-xs text-gray-400">Category</span>}
                        {o.kind === 'brand' && <span className="text-xs text-gray-400">Brand</span>}
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ul>
          {term.length >= 2 && suggest.isError && <p className="px-3 py-2 text-xs text-gray-500">Suggestions are unavailable right now. Press Enter to search.</p>}
        </div>
      )}
    </div>
  );
}

function OptionIcon({ option }: { option: Option }) {
  const box = 'flex size-9 shrink-0 items-center justify-center rounded-lg bg-gray-50 text-gray-400 [&_svg]:size-4';
  if (option.kind === 'product')
    return (
      <span className="relative size-9 shrink-0 overflow-hidden rounded-lg bg-gray-50">
        <SmartImage src={option.imageUrl} alt="" fill sizes="36px" className="object-contain p-0.5" />
      </span>
    );
  if (option.kind === 'recent')
    return (
      <span className={box}>
        <Clock />
      </span>
    );
  if (option.kind === 'category')
    return (
      <span className={box}>
        <LayoutGrid />
      </span>
    );
  if (option.kind === 'brand')
    return (
      <span className={box}>
        <Tag />
      </span>
    );
  return (
    <span className={box}>
      <Search />
    </span>
  );
}
