'use client';

import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts';
import { formatNumber } from '../lib/format';
import type { StatusGroupCount } from '../lib/order-rules';

const COLORS: Record<string, string> = {
  fulfil: '#1E4DD8',
  transit: '#6B8EF5',
  delivered: '#16A34A',
  returns: '#F59E0B',
  awaiting: '#94A3B8',
  cancelled: '#DC2626',
};

/** Orders split into six status groups, each read beside its figure (legend is the data). */
export function StatusDonut({ total, groups }: { total: number; groups: StatusGroupCount[] }) {
  const data = groups.filter((g) => g.count > 0);
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <div className="relative size-40 shrink-0" role="img" aria-label={`Orders by status, ${total} total`}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data.length ? data : [{ key: 'none', count: 1 }]} dataKey="count" nameKey="label" innerRadius="68%" outerRadius="100%" paddingAngle={data.length > 1 ? 2 : 0} stroke="none" isAnimationActive={false}>
              {(data.length ? data : [{ key: 'none' }]).map((g) => (
                <Cell key={g.key} fill={COLORS[g.key] ?? '#E5E7EB'} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-2xl font-extrabold text-navy-900 tabular-nums">{formatNumber(total)}</span>
          <span className="text-xs text-gray-500">orders</span>
        </div>
      </div>
      <ul className="w-full space-y-2 text-sm">
        {groups.map((g) => (
          <li key={g.key} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: COLORS[g.key] }} aria-hidden />
            <span className="flex-1 text-gray-600">{g.label}</span>
            <span className="font-semibold text-navy-900 tabular-nums">{formatNumber(g.count)}</span>
            <span className="w-11 text-right text-xs text-gray-400 tabular-nums">{Math.round(g.share * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
