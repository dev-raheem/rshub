'use client';

import { formatINR } from '@rshub/shared';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { shortDayLabel } from '../lib/dates';
import { compactINR } from '../lib/format';
import type { SalesPoint } from '../lib/types';

export type SalesMetric = 'revenuePaise' | 'orders' | 'units';

const LABEL: Record<SalesMetric, string> = { revenuePaise: 'Revenue', orders: 'Orders', units: 'Units sold' };

export function SalesChart({ data, metric = 'revenuePaise', height = 260, variant = 'area' }: { data: SalesPoint[]; metric?: SalesMetric; height?: number; variant?: 'area' | 'bar' }) {
  const fmt = (v: number) => (metric === 'revenuePaise' ? formatINR(v) : v.toLocaleString('en-IN'));
  const axis = (v: number) => (metric === 'revenuePaise' ? compactINR(v) : String(v));
  const common = (
    <>
      <CartesianGrid vertical={false} stroke="#EEF0F4" />
      <XAxis dataKey="date" tickFormatter={shortDayLabel} tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} minTickGap={24} />
      <YAxis tickFormatter={axis} tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} width={56} allowDecimals={false} />
      <Tooltip
        cursor={{ stroke: '#C7D2FE', fill: 'rgba(53,99,230,0.06)' }}
        contentStyle={{ borderRadius: 12, border: '1px solid #EAECF0', boxShadow: '0 8px 24px rgba(10,22,51,0.08)', fontSize: 12 }}
        labelFormatter={(l) => shortDayLabel(String(l))}
        formatter={(v) => [fmt(Number(v)), LABEL[metric]]}
      />
    </>
  );
  return (
    <div style={{ height }} role="img" aria-label={`${LABEL[metric]} by day chart`}>
      <ResponsiveContainer width="100%" height="100%">
        {variant === 'bar' ? (
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            {common}
            <Bar dataKey={metric} fill="#1E4DD8" radius={[6, 6, 0, 0]} maxBarSize={28} />
          </BarChart>
        ) : (
          <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="sellerArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1E4DD8" stopOpacity={0.25} />
                <stop offset="100%" stopColor="#1E4DD8" stopOpacity={0} />
              </linearGradient>
            </defs>
            {common}
            <Area type="monotone" dataKey={metric} stroke="#1E4DD8" strokeWidth={2.25} fill="url(#sellerArea)" />
          </AreaChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
