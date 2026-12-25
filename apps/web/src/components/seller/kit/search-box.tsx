'use client';

import { Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';

/** Debounced search input. */
export function SearchBox({ value, onChange, placeholder, label, delay = 350 }: { value: string; onChange: (v: string) => void; placeholder: string; label: string; delay?: number }) {
  const [text, setText] = useState(value);
  // Sync from the parent (e.g. URL state changed) during render instead of in an effect.
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    setText(value);
  }
  useEffect(() => {
    if (text === value) return;
    const t = setTimeout(() => onChange(text.trim()), delay);
    return () => clearTimeout(t);
  }, [text, value, onChange, delay]);
  return (
    <div className="relative w-full sm:max-w-xs">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-gray-400" aria-hidden />
      <input
        type="search"
        aria-label={label}
        value={text}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        className="h-10 w-full rounded-xl border border-gray-300 bg-white pr-9 pl-9 text-sm text-navy-900 placeholder:text-gray-400 focus:border-brand-600 focus:ring-4 focus:ring-brand-100 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      {text && (
        <button type="button" onClick={() => { setText(''); onChange(''); }} aria-label="Clear search" className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-gray-400 hover:bg-gray-100">
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}
