'use client';

import { X } from 'lucide-react';
import { useState } from 'react';

/** Tag-style list input: Enter or comma adds, Backspace on empty removes the last chip. */
export function ChipInput({ id, value, onChange, max, maxLength, placeholder, invalid }: { id: string; value: string[]; onChange: (v: string[]) => void; max: number; maxLength: number; placeholder?: string; invalid?: boolean }) {
  const [text, setText] = useState('');
  const add = (raw: string) => {
    const parts = raw.split(',').map((s) => s.trim().slice(0, maxLength)).filter(Boolean);
    if (parts.length === 0) return;
    const next = [...value];
    for (const p of parts) if (!next.some((x) => x.toLowerCase() === p.toLowerCase()) && next.length < max) next.push(p);
    onChange(next);
    setText('');
  };
  return (
    <div
      className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-xl border border-gray-300 bg-white px-2 py-1.5 focus-within:border-brand-600 focus-within:ring-4 focus-within:ring-brand-100 aria-[invalid=true]:border-danger-500"
      aria-invalid={invalid || undefined}
    >
      {value.map((v) => (
        <span key={v} className="inline-flex items-center gap-1 rounded-lg bg-brand-50 py-1 pr-1 pl-2.5 text-xs font-semibold text-brand-700">
          {v}
          <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))} className="rounded p-0.5 hover:bg-brand-100">
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        id={id}
        value={text}
        disabled={value.length >= max}
        placeholder={value.length >= max ? `Maximum ${max}` : placeholder}
        onChange={(e) => {
          if (e.target.value.endsWith(',')) add(e.target.value);
          else setText(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            add(text);
          } else if (e.key === 'Backspace' && text === '' && value.length > 0) onChange(value.slice(0, -1));
        }}
        onBlur={() => add(text)}
        className="h-7 min-w-32 flex-1 border-0 bg-transparent px-1 text-sm text-navy-900 placeholder:text-gray-400 focus:outline-none"
      />
    </div>
  );
}
