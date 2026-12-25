'use client';

import { AlertTriangle, ArrowRight, Boxes, ClipboardCheck, IndianRupee, PackageCheck, ShoppingBag, Store, Undo2, Users } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { SmartImage } from '@/components/ui/smart-image';
import { errorMessage } from '@/lib/api';
import { cn, formatINR } from '@/lib/utils';
import { useAdminQuery, useCan } from '../hooks/use-admin';
import { Gate } from '../kit/gate';
import { PageHeader } from '../kit/page-header';
import { Panel } from '../kit/panel';
import { StatCard } from '../kit/stat-card';
import { deltaRatio, formatCompactINR, formatNumber, istDate, presetRange, RANGE_PRESETS, type RangePreset } from '../lib/format';
import { groupOrderStatuses } from '../lib/order-rules';
import type { AnalyticsOverview, CategoryRevenueRow, InventoryItemView, RangeResponse, SalesResponse, TopProductRow, TopSellerRow } from '../lib/types';
import { SalesChart } from './sales-chart';
import { StatusDonut } from './status-donut';

function sum(series: SalesResponse | undefined, key: 'revenuePaise' | 'orders') {
  return (series?.series ?? []).reduce((s, p) => s + p[key], 0);
}

function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-xl bg-gray-100 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn('rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors sm:px-3', value === o.value ? 'bg-white text-navy-900 shadow-sm' : 'text-gray-500 hover:text-navy-900')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Loading({ h = 'h-48' }: { h?: string }) {
  return <Skeleton className={cn('w-full rounded-xl', h)} />;
}

function Dashboard() {
  const can = useCan();
  const [preset, setPreset] = useState<RangePreset>('30d');
  const [metric, setMetric] = useState<'revenue' | 'orders'>('revenue');
  const [today] = useState(() => istDate(new Date()));
  const { current, previous, granularity } = presetRange(preset, today);
  const range = { from: current.from, to: current.to };

  const overview = useAdminQuery<AnalyticsOverview>('/admin/analytics/overview');
  const sales = useAdminQuery<SalesResponse>('/admin/analytics/sales', { ...range, granularity });
  const prevSales = useAdminQuery<SalesResponse>('/admin/analytics/sales', { ...previous, granularity });
  const byStatus = useAdminQuery<RangeResponse<{ status: string; count: number }>>('/admin/analytics/orders-by-status', range);
  const methods = useAdminQuery<RangeResponse<{ method: 'RAZORPAY' | 'COD'; orders: number; revenuePaise: number }>>('/admin/analytics/payment-methods', range);
  const categories = useAdminQuery<RangeResponse<CategoryRevenueRow>>('/admin/analytics/categories', range);
  const topProducts = useAdminQuery<RangeResponse<TopProductRow>>('/admin/analytics/top-products', { ...range, limit: 6 });
  const topSellers = useAdminQuery<RangeResponse<TopSellerRow>>('/admin/analytics/top-sellers', { ...range, limit: 6 });
  const lowStock = useAdminQuery<{ items: InventoryItemView[]; total: number }>(can('inventory.manage') ? '/admin/inventory/low-stock' : null, { pageSize: 6 });
  const pendingReviews = useAdminQuery<{ total: number }>(can('reviews.moderate') ? '/admin/reviews' : null, { status: 'PENDING', pageSize: 1 });
  const pendingReturns = useAdminQuery<{ total: number }>(can('returns.manage') ? '/admin/returns' : null, { status: 'REQUESTED', pageSize: 1 });

  const o = overview.data;
  const rangeRevenue = sum(sales.data, 'revenuePaise');
  const rangeOrders = sum(sales.data, 'orders');
  const status = groupOrderStatuses(byStatus.data?.items ?? []);
  const methodTotal = (methods.data?.items ?? []).reduce((s, m) => s + m.revenuePaise, 0);
  const catMax = Math.max(1, ...(categories.data?.items ?? []).map((c) => c.revenuePaise));
  const rangeLabel = RANGE_PRESETS.find((p) => p.value === preset)!.label.toLowerCase();

  const queue = [
    { label: 'Products awaiting review', count: o?.products.pendingReview, href: '/admin/moderation', icon: <ClipboardCheck />, show: can('catalog.moderate') },
    { label: 'Sellers awaiting KYC review', count: o?.sellers.pending, href: '/admin/sellers?status=PENDING_REVIEW', icon: <Store />, show: can('sellers.read') },
    { label: 'Reviews to moderate', count: pendingReviews.data?.total, href: '/admin/reviews?status=PENDING', icon: <ClipboardCheck />, show: can('reviews.moderate') },
    { label: 'Return requests', count: pendingReturns.data?.total, href: '/admin/returns?status=REQUESTED', icon: <Undo2 />, show: can('returns.manage') },
    { label: 'Pending refunds', count: o?.refunds.pendingCount, href: '/admin/refunds?status=PENDING', icon: <IndianRupee />, show: can('refunds.manage') },
    { label: 'Orders to fulfil', count: o?.orders.pending, href: '/admin/orders?status=CONFIRMED', icon: <PackageCheck />, show: can('orders.read') },
  ].filter((q) => q.show);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description="Marketplace performance in Indian Standard Time. Revenue counts captured online payments and non-cancelled COD orders."
        actions={<Segmented label="Date range" value={preset} onChange={setPreset} options={RANGE_PRESETS} />}
      />

      {overview.isError ? (
        <ErrorState title="Couldn’t load the overview" description={errorMessage(overview.error)} onRetry={() => void overview.refetch()} />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <StatCard
            label={`Revenue · ${rangeLabel}`}
            value={formatINR(rangeRevenue)}
            icon={<IndianRupee />}
            loading={sales.isLoading}
            delta={prevSales.data && sales.data ? deltaRatio(rangeRevenue, sum(prevSales.data, 'revenuePaise')) : undefined}
            deltaLabel="vs previous"
          />
          <StatCard
            label={`Orders · ${rangeLabel}`}
            value={formatNumber(rangeOrders)}
            icon={<ShoppingBag />}
            tone="accent"
            loading={sales.isLoading}
            delta={prevSales.data && sales.data ? deltaRatio(rangeOrders, sum(prevSales.data, 'orders')) : undefined}
            deltaLabel="vs previous"
          />
          <StatCard label="Today’s revenue" value={o ? formatINR(o.revenue.todayPaise) : '—'} icon={<IndianRupee />} tone="success" loading={overview.isLoading} hint={o ? `${formatNumber(o.orders.today)} orders today` : undefined} />
          <StatCard label="This month" value={o ? formatINR(o.revenue.monthPaise) : '—'} icon={<IndianRupee />} tone="navy" loading={overview.isLoading} hint={o ? `All time ${formatCompactINR(o.revenue.totalPaise)}` : undefined} />
          <StatCard label="Average order value" value={o ? formatINR(o.aovPaise) : '—'} icon={<ShoppingBag />} loading={overview.isLoading} hint={o ? `${formatNumber(o.orders.total)} revenue orders` : undefined} />
          <StatCard
            label="Pending fulfilment"
            value={o ? formatNumber(o.orders.pending) : '—'}
            icon={<PackageCheck />}
            tone="warning"
            loading={overview.isLoading}
            hint="Confirmed, processing or packed"
            href={can('orders.read') ? '/admin/orders?status=CONFIRMED' : undefined}
          />
          <StatCard label="Customers" value={o ? formatNumber(o.customers) : '—'} icon={<Users />} loading={overview.isLoading} href={can('customers.read') ? '/admin/customers' : undefined} />
          <StatCard
            label="Sellers"
            value={o ? formatNumber(o.sellers.approved) : '—'}
            icon={<Store />}
            tone="accent"
            loading={overview.isLoading}
            hint={o ? `${o.sellers.pending} pending · ${o.sellers.suspended} suspended` : undefined}
            href={can('sellers.read') ? '/admin/sellers' : undefined}
          />
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel
          className="xl:col-span-2"
          title={metric === 'revenue' ? 'Revenue' : 'Orders'}
          description={`${granularity === 'day' ? 'Daily' : 'Monthly'} · ${current.from} to ${current.to}`}
          action={
            <Segmented
              label="Chart metric"
              value={metric}
              onChange={setMetric}
              options={[
                { value: 'revenue', label: 'Revenue' },
                { value: 'orders', label: 'Orders' },
              ]}
            />
          }
        >
          {sales.isLoading ? <Loading h="h-72" /> : sales.isError ? <ErrorState description={errorMessage(sales.error)} onRetry={() => void sales.refetch()} /> : <SalesChart series={sales.data!.series} granularity={granularity} metric={metric} />}
        </Panel>
        <Panel title="Orders by status" description={`Placed in the last ${rangeLabel}`}>
          {byStatus.isLoading ? <Loading /> : byStatus.isError ? <ErrorState description={errorMessage(byStatus.error)} onRetry={() => void byStatus.refetch()} /> : <StatusDonut total={status.total} groups={status.groups} />}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Needs attention" description="Queues waiting on your team">
          {overview.isLoading ? (
            <Loading />
          ) : queue.length === 0 ? (
            <p className="text-sm text-gray-500">No queues for your role.</p>
          ) : (
            <ul className="-my-1 divide-y divide-gray-100">
              {queue.map((q) => (
                <li key={q.label}>
                  <Link href={q.href} className="group flex items-center gap-3 py-2.5">
                    <span className="flex size-8 items-center justify-center rounded-lg bg-gray-100 text-gray-600 [&_svg]:size-4">{q.icon}</span>
                    <span className="flex-1 text-sm text-navy-800">{q.label}</span>
                    <span className={cn('rounded-full px-2 py-0.5 text-xs font-bold tabular-nums', q.count ? 'bg-accent-50 text-accent-700' : 'bg-gray-100 text-gray-500')}>{q.count ?? '—'}</span>
                    <ArrowRight className="size-4 text-gray-300 group-hover:text-brand-600" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Payment methods" description="Revenue orders in range">
          {methods.isLoading ? (
            <Loading />
          ) : methods.isError ? (
            <ErrorState description={errorMessage(methods.error)} onRetry={() => void methods.refetch()} />
          ) : (
            <div className="space-y-4">
              <div className="flex h-3 overflow-hidden rounded-full bg-gray-100" aria-hidden>
                {(methods.data?.items ?? []).map((m) => (
                  <div key={m.method} className={m.method === 'RAZORPAY' ? 'bg-brand-600' : 'bg-accent-500'} style={{ width: `${methodTotal ? (m.revenuePaise / methodTotal) * 100 : 0}%` }} />
                ))}
              </div>
              <ul className="space-y-3">
                {(methods.data?.items ?? []).map((m) => (
                  <li key={m.method} className="flex items-center gap-3 text-sm">
                    <span className={cn('size-2.5 rounded-full', m.method === 'RAZORPAY' ? 'bg-brand-600' : 'bg-accent-500')} aria-hidden />
                    <span className="flex-1 text-gray-600">{m.method === 'RAZORPAY' ? 'Online (Razorpay)' : 'Cash on Delivery'}</span>
                    <span className="text-right">
                      <span className="block font-semibold text-navy-900 tabular-nums">{formatINR(m.revenuePaise)}</span>
                      <span className="block text-xs text-gray-500">
                        {formatNumber(m.orders)} orders · {methodTotal ? Math.round((m.revenuePaise / methodTotal) * 100) : 0}%
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
              {o && (
                <p className="rounded-xl bg-gray-50 px-3 py-2 text-xs text-gray-500">
                  Refunds processed (all time): <strong className="text-navy-900">{formatINR(o.refunds.processedPaise)}</strong>
                </p>
              )}
            </div>
          )}
        </Panel>

        <Panel title="Revenue by category" description="Top-level categories">
          {categories.isLoading ? (
            <Loading />
          ) : categories.isError ? (
            <ErrorState description={errorMessage(categories.error)} onRetry={() => void categories.refetch()} />
          ) : (categories.data?.items ?? []).every((c) => c.revenuePaise === 0) ? (
            <p className="py-8 text-center text-sm text-gray-500">No category sales in this range yet.</p>
          ) : (
            <ul className="space-y-2.5">
              {(categories.data?.items ?? [])
                .filter((c) => c.revenuePaise > 0)
                .slice(0, 7)
                .map((c) => (
                  <li key={c.categoryId} className="text-sm">
                    <div className="flex justify-between gap-2">
                      <span className="truncate text-navy-800">{c.name}</span>
                      <span className="font-semibold text-navy-900 tabular-nums">{formatCompactINR(c.revenuePaise)}</span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-gray-100">
                      <div className="h-full rounded-full bg-brand-600" style={{ width: `${(c.revenuePaise / catMax) * 100}%` }} />
                    </div>
                  </li>
                ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Top products" description="By revenue in range" bodyClassName="p-0">
          {topProducts.isLoading ? (
            <div className="p-5">
              <Loading />
            </div>
          ) : topProducts.isError ? (
            <div className="p-5">
              <ErrorState description={errorMessage(topProducts.error)} onRetry={() => void topProducts.refetch()} />
            </div>
          ) : (topProducts.data?.items ?? []).length === 0 ? (
            <p className="p-8 text-center text-sm text-gray-500">No product sales in this range yet.</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {topProducts.data!.items.map((p, i) => (
                <li key={p.productId} className="flex items-center gap-3 px-5 py-2.5">
                  <span className="w-4 text-xs font-bold text-gray-400 tabular-nums">{i + 1}</span>
                  <span className="relative size-10 shrink-0 overflow-hidden rounded-lg border border-gray-100 bg-gray-50">
                    <SmartImage src={p.imageUrl} alt="" fill sizes="40px" className="object-contain" />
                  </span>
                  <span className="min-w-0 flex-1">
                    {can('catalog.read') ? (
                      <Link href={`/admin/products/${p.productId}`} className="block truncate text-sm font-semibold text-navy-900 hover:text-brand-700">
                        {p.title}
                      </Link>
                    ) : (
                      <span className="block truncate text-sm font-semibold text-navy-900">{p.title}</span>
                    )}
                    <span className="text-xs text-gray-500">
                      {p.storeName ?? 'Deleted product'} · {formatNumber(p.units)} units
                    </span>
                  </span>
                  <span className="text-sm font-semibold text-navy-900 tabular-nums">{formatINR(p.revenuePaise)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Top sellers" description="By item revenue in range" bodyClassName="p-0">
          {topSellers.isLoading ? (
            <div className="p-5">
              <Loading />
            </div>
          ) : topSellers.isError ? (
            <div className="p-5">
              <ErrorState description={errorMessage(topSellers.error)} onRetry={() => void topSellers.refetch()} />
            </div>
          ) : (topSellers.data?.items ?? []).length === 0 ? (
            <p className="p-8 text-center text-sm text-gray-500">No seller sales in this range yet.</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {topSellers.data!.items.map((s, i) => (
                <li key={s.sellerId} className="flex items-center gap-3 px-5 py-2.5">
                  <span className="w-4 text-xs font-bold text-gray-400 tabular-nums">{i + 1}</span>
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-sm font-bold text-brand-700">{s.storeName.slice(0, 2).toUpperCase()}</span>
                  <span className="min-w-0 flex-1">
                    {can('sellers.read') ? (
                      <Link href={`/admin/sellers/${s.sellerId}`} className="block truncate text-sm font-semibold text-navy-900 hover:text-brand-700">
                        {s.storeName}
                      </Link>
                    ) : (
                      <span className="block truncate text-sm font-semibold text-navy-900">{s.storeName}</span>
                    )}
                    <span className="text-xs text-gray-500">
                      {formatNumber(s.orders)} orders · {formatNumber(s.units)} units
                    </span>
                  </span>
                  <span className="text-sm font-semibold text-navy-900 tabular-nums">{formatINR(s.revenuePaise)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {can('inventory.manage') && (
        <Panel
          title="Low stock"
          description="Variants at or below their threshold, lowest first"
          action={
            <Link href="/admin/inventory" className="text-sm font-semibold text-brand-600 hover:underline">
              Manage inventory
            </Link>
          }
          bodyClassName="p-0"
        >
          {lowStock.isLoading ? (
            <div className="p-5">
              <Loading h="h-32" />
            </div>
          ) : lowStock.isError ? (
            <div className="p-5">
              <ErrorState description={errorMessage(lowStock.error)} onRetry={() => void lowStock.refetch()} />
            </div>
          ) : (lowStock.data?.items ?? []).length === 0 ? (
            <div className="flex items-center gap-3 p-5 text-sm text-gray-500">
              <Boxes className="size-5 text-success-500" aria-hidden /> Every active variant is above its low-stock threshold.
            </div>
          ) : (
            <ul className="grid divide-y divide-gray-100 sm:grid-cols-2 sm:divide-y-0">
              {lowStock.data!.items.map((v) => (
                <li key={v.variantId} className="flex items-center gap-3 px-5 py-3 sm:border-b sm:border-gray-100">
                  <span className="relative size-10 shrink-0 overflow-hidden rounded-lg border border-gray-100 bg-gray-50">
                    <SmartImage src={v.product.imageUrl} alt="" fill sizes="40px" className="object-contain" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-navy-900">{v.product.title}</span>
                    <span className="text-xs text-gray-500">
                      {v.sku} · {v.seller.storeName}
                    </span>
                  </span>
                  <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold', v.stock === 0 ? 'bg-danger-50 text-danger-500' : 'bg-warning-50 text-amber-700')}>
                    {v.stock === 0 && <AlertTriangle className="size-3" aria-hidden />}
                    {v.stock} left
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
    </div>
  );
}

export function DashboardView() {
  return (
    <Gate permission="analytics.read">
      <Dashboard />
    </Gate>
  );
}
