'use client';

import { cn } from '@/lib/utils';

export interface FilterTab {
  value: string;
  label: string;
  count?: number;
  alert?: boolean;
}

/** Horizontal status filter (scrollable on mobile). */
export function FilterTabs({ tabs, value, onChange, label }: { tabs: FilterTab[]; value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
      {tabs.map((t) => {
        const active = t.value === value;
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.value)}
            className={cn(
              'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors',
              active ? 'border-navy-900 bg-navy-900 text-white' : 'border-gray-200 bg-white text-navy-800 hover:border-gray-300 hover:bg-gray-50',
            )}
          >
            {t.label}
            {t.count != null && (
              <span className={cn('rounded-full px-1.5 text-xs tabular-nums', active ? 'bg-white/20' : t.alert ? 'bg-danger-50 text-danger-500' : 'bg-gray-100 text-gray-600')}>{t.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
