'use client';

import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatINR } from '@/lib/utils';
import { formatBucketLabel, formatCompactINR, formatNumber } from '../lib/format';
import type { SalesPoint } from '../lib/types';

const BRAND = '#1E4DD8';
const ACCENT = '#FF7A1A';

function ChartTooltip({ active, payload, granularity, metric }: { active?: boolean; payload?: { payload: SalesPoint }[]; granularity: 'day' | 'month'; metric: 'revenue' | 'orders' }) {
  const p = active ? payload?.[0]?.payload : undefined;
  if (!p) return null;
  return (
    <div className="rounded-xl border border-gray-100 bg-white px-3 py-2 text-xs shadow-pop">
      <p className="font-semibold text-navy-900">{formatBucketLabel(p.date, granularity)}</p>
      <p className={metric === 'revenue' ? 'mt-1 font-bold text-brand-700' : 'mt-1 text-gray-600'}>Revenue {formatINR(p.revenuePaise)}</p>
      <p className={metric === 'orders' ? 'font-bold text-accent-600' : 'text-gray-600'}>
        {formatNumber(p.orders)} orders · {formatNumber(p.units)} units
      </p>
    </div>
  );
}

export function SalesChart({ series, granularity, metric }: { series: SalesPoint[]; granularity: 'day' | 'month'; metric: 'revenue' | 'orders' }) {
  const common = {
    data: series,
    margin: { top: 8, right: 8, left: 0, bottom: 0 },
  };
  const xAxis = (
    <XAxis
      dataKey="date"
      tickFormatter={(d: string) => formatBucketLabel(d, granularity)}
      tick={{ fontSize: 11, fill: '#667085' }}
      axisLine={false}
      tickLine={false}
      minTickGap={24}
    />
  );
  const grid = <CartesianGrid vertical={false} stroke="#EEF0F4" />;
  return (
    <div className="h-72 w-full" role="img" aria-label={`${metric === 'revenue' ? 'Revenue' : 'Orders'} per ${granularity}`}>
      <ResponsiveContainer width="100%" height="100%">
        {metric === 'revenue' ? (
          <AreaChart {...common}>
            <defs>
              <linearGradient id="rev-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={BRAND} stopOpacity={0.22} />
                <stop offset="100%" stopColor={BRAND} stopOpacity={0} />
              </linearGradient>
            </defs>
            {grid}
            {xAxis}
            <YAxis tickFormatter={(v: number) => formatCompactINR(v)} tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} width={56} />
            <Tooltip content={<ChartTooltip granularity={granularity} metric="revenue" />} cursor={{ stroke: '#C7D2FE' }} />
            <Area type="monotone" dataKey="revenuePaise" stroke={BRAND} strokeWidth={2} fill="url(#rev-fill)" activeDot={{ r: 4 }} isAnimationActive={false} />
          </AreaChart>
        ) : (
          <BarChart {...common}>
            {grid}
            {xAxis}
            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} width={40} />
            <Tooltip content={<ChartTooltip granularity={granularity} metric="orders" />} cursor={{ fill: '#FFF4EC' }} />
            <Bar dataKey="orders" fill={ACCENT} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
