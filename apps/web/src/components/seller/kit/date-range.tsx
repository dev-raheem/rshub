'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { daysBetween, isValidDay, lastNDays, monthToDate, type DayRange } from '../lib/dates';

const PRESETS = [
  { key: '7', label: '7 days', range: () => lastNDays(7) },
  { key: '30', label: '30 days', range: () => lastNDays(30) },
  { key: '90', label: '90 days', range: () => lastNDays(90) },
  { key: 'mtd', label: 'This month', range: () => monthToDate() },
] as const;

/** IST date-range picker with presets (max 366 days, matching the API cap). */
export function DateRangePicker({ value, onChange }: { value: DayRange; onChange: (r: DayRange) => void }) {
  const [from, setFrom] = useState(value.from);
  const [to, setTo] = useState(value.to);
  const valid = isValidDay(from) && isValidDay(to) && from <= to && daysBetween(from, to) <= 366;
  const dirty = from !== value.from || to !== value.to;
  return (
    <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
      <div className="no-scrollbar flex gap-1 overflow-x-auto rounded-xl bg-gray-100 p-1">
        {PRESETS.map((p) => {
          const r = p.range();
          const active = r.from === value.from && r.to === value.to;
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => {
                setFrom(r.from);
                setTo(r.to);
                onChange(r);
              }}
              className={cn('h-8 shrink-0 rounded-lg px-3 text-xs font-semibold transition-colors', active ? 'bg-white text-navy-900 shadow-sm' : 'text-gray-600 hover:text-navy-900')}
              aria-pressed={active}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onChange({ from, to });
        }}
      >
        <Input type="date" aria-label="From date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="h-9 w-[9.5rem] text-xs" />
        <span className="text-xs text-gray-400">to</span>
        <Input type="date" aria-label="To date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="h-9 w-[9.5rem] text-xs" />
        <Button type="submit" size="sm" variant="outline" disabled={!valid || !dirty}>
          Apply
        </Button>
      </form>
    </div>
  );
}
