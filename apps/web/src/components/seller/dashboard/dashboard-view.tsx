'use client';

import { formatINR, type Paginated } from '@rshub/shared';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, Boxes, Clock, IndianRupee, Package, PackagePlus, ShoppingBag, Star, Truck, Undo2, Wallet } from 'lucide-react';
import Link from 'next/link';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { SmartImage } from '@/components/ui/smart-image';
import { Button } from '@/components/ui/button';
import { api, errorMessage } from '@/lib/api';
import { cn, formatDateTime } from '@/lib/utils';
import { PageHeader } from '../kit/page-header';
import { SalesChart } from '../kit/sales-chart';
import { SectionCard } from '../kit/section-card';
import { StatCard, StatCardSkeleton } from '../kit/stat-card';
import { relativeDuration } from '../lib/dates';
import { plural } from '../lib/format';
import { sk } from '../lib/keys';
import type { InventoryItemView, SellerAnalytics, SellerDashboard, SellerOrderSummary } from '../lib/types';
import { useCurrentSeller } from '../shell/seller-context';

export function DashboardView() {
  const seller = useCurrentSeller();
  const dash = useQuery({ queryKey: sk.dashboard, queryFn: () => api<SellerDashboard>('/seller/dashboard'), refetchInterval: 120_000 });
  const d = dash.data;

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Seller dashboard"
        title={`Namaste, ${seller.storeName}`}
        description={d ? `Here’s how your store is doing today, ${new Date(`${d.today}T00:00:00+05:30`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}.` : 'Here’s how your store is doing.'}
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/seller/orders">
                <ShoppingBag className="size-4" /> Orders
              </Link>
            </Button>
            <Button asChild variant="primary">
              <Link href="/seller/products/new">
                <PackagePlus className="size-4" /> Add product
              </Link>
            </Button>
          </>
        }
      />

      {dash.isError ? (
        <ErrorState title="Couldn’t load your dashboard" description={errorMessage(dash.error)} onRetry={() => void dash.refetch()} />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          {!d ? (
            Array.from({ length: 8 }, (_, i) => <StatCardSkeleton key={i} />)
          ) : (
            <>
              <StatCard label="Revenue today" value={formatINR(d.revenue.todayPaise)} hint={`${formatINR(d.revenue.last7DaysPaise)} in the last 7 days`} icon={<IndianRupee />} tone="success" />
              <StatCard label="Orders today" value={d.ordersToday.toLocaleString('en-IN')} hint={`${formatINR(d.revenue.last30DaysPaise)} revenue in 30 days`} icon={<ShoppingBag />} />
              <StatCard label="Pending shipments" value={d.pendingShipments.toLocaleString('en-IN')} hint="Confirmed, processing or packed" icon={<Truck />} tone={d.pendingShipments > 0 ? 'accent' : 'brand'} />
              <StatCard label="Open returns" value={d.openReturns.toLocaleString('en-IN')} hint="Waiting for your action" icon={<Undo2 />} tone={d.openReturns > 0 ? 'warning' : 'brand'} />
              <StatCard label="Active products" value={d.activeProducts.toLocaleString('en-IN')} hint="Live on the storefront" icon={<Package />} />
              <StatCard label="Low stock" value={d.lowStockVariants.toLocaleString('en-IN')} hint={`${plural(d.outOfStockVariants, 'variant')} out of stock`} icon={<Boxes />} tone={d.lowStockVariants > 0 ? 'warning' : 'brand'} />
              <StatCard label="Store rating" value={d.rating.average != null ? `${d.rating.average.toFixed(1)} ★` : '—'} hint={d.rating.count ? `From ${plural(d.rating.count, 'review')}` : 'No reviews yet'} icon={<Star />} tone="warning" />
              <StatCard label="Ready for payout" value={formatINR(d.payouts.eligible.amountPaise)} hint={`${plural(d.payouts.eligible.count, 'settlement line')}`} icon={<Wallet />} tone="navy" />
            </>
          )}
        </div>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <SalesCard />
        <PayoutCard dash={d} loading={dash.isPending} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <NeedsActionCard />
        <LowStockCard />
      </div>
    </div>
  );
}

function SalesCard() {
  const q = useQuery({ queryKey: sk.analytics({ days: 30 }), queryFn: () => api<SellerAnalytics>('/seller/analytics') });
  return (
    <SectionCard
      title="Sales — last 30 days"
      description={q.data ? `${formatINR(q.data.totals.revenuePaise)} from ${plural(q.data.totals.orders, 'order')} · ${plural(q.data.totals.units, 'unit')}` : 'Revenue by day (IST)'}
      action={
        <Link href="/seller/analytics" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:underline">
          Analytics <ArrowRight className="size-4" />
        </Link>
      }
    >
      {q.isPending ? (
        <Skeleton className="h-[260px] w-full rounded-xl" />
      ) : q.isError ? (
        <ErrorState title="Couldn’t load sales" description={errorMessage(q.error)} onRetry={() => void q.refetch()} />
      ) : q.data.totals.orders === 0 ? (
        <EmptyState icon={<IndianRupee />} title="No sales in the last 30 days" description="Once customers order your products, daily revenue appears here." className="py-10" />
      ) : (
        <SalesChart data={q.data.series} />
      )}
    </SectionCard>
  );
}

function PayoutCard({ dash, loading }: { dash?: SellerDashboard; loading: boolean }) {
  const rows = dash
    ? [
        { label: 'Pending delivery / return window', v: dash.payouts.pending, cls: 'bg-amber-400' },
        { label: 'Eligible for next payout', v: dash.payouts.eligible, cls: 'bg-success-500' },
        { label: 'In a payout batch', v: dash.payouts.inPayout, cls: 'bg-brand-500' },
        { label: 'Paid out', v: dash.payouts.paid, cls: 'bg-navy-800' },
      ]
    : [];
  return (
    <SectionCard
      title="Settlements"
      description="Net payable after commission, fees and taxes"
      action={
        <Link href="/seller/payouts" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:underline">
          Payouts <ArrowRight className="size-4" />
        </Link>
      }
    >
      {loading || !dash ? (
        <div className="space-y-3">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-12 w-full rounded-xl" />)}</div>
      ) : (
        <ul className="space-y-2.5">
          {rows.map((r) => (
            <li key={r.label} className="flex items-center gap-3 rounded-xl bg-gray-50 px-3.5 py-3">
              <span className={cn('size-2.5 shrink-0 rounded-full', r.cls)} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-navy-900">{r.label}</p>
                <p className="text-xs text-gray-500">{plural(r.v.count, 'line')}</p>
              </div>
              <p className="font-display font-bold text-navy-900 tabular-nums">{formatINR(r.v.amountPaise)}</p>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

function NeedsActionCard() {
  const q = useQuery({
    queryKey: sk.orderList({ status: 'CONFIRMED', pageSize: 6 }),
    queryFn: () => api<Paginated<SellerOrderSummary>>('/seller/orders', { query: { status: 'CONFIRMED', pageSize: 6 } }),
  });
  return (
    <SectionCard
      title="Orders needing action"
      description="Accept confirmed orders within 24 hours"
      action={
        <Link href="/seller/orders?status=CONFIRMED" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:underline">
          View all <ArrowRight className="size-4" />
        </Link>
      }
      bodyClassName="p-0 sm:p-0"
    >
      {q.isPending ? (
        <div className="space-y-2 p-4">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}</div>
      ) : q.isError ? (
        <div className="p-4"><ErrorState description={errorMessage(q.error)} onRetry={() => void q.refetch()} /></div>
      ) : q.data.items.length === 0 ? (
        <EmptyState icon={<ShoppingBag />} title="You’re all caught up" description="New confirmed orders will appear here for you to accept." className="py-10" />
      ) : (
        <ul className="divide-y divide-gray-100">
          {q.data.items.map((o) => (
            <li key={o.shipmentId}>
              <Link href={`/seller/orders/${o.shipmentId}`} className={cn('flex items-center gap-3 px-4 py-3 transition-colors hover:bg-gray-50 sm:px-5', o.slaBreached && 'bg-danger-50/40')}>
                <SmartImage src={o.items[0]?.imageUrl} alt="" width={48} height={48} className="size-12 shrink-0 rounded-xl border border-gray-100 object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-navy-900">{o.items[0]?.title ?? o.orderNumber}</p>
                  <p className="text-xs text-gray-500">
                    #{o.orderNumber} · {plural(o.totals.itemCount, 'item')} · {o.buyer.city}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-navy-900 tabular-nums">{formatINR(o.totals.netPaise)}</p>
                  {o.slaBreached ? (
                    <p className="inline-flex items-center gap-1 text-xs font-semibold text-danger-500"><AlertTriangle className="size-3" aria-hidden /> SLA breached</p>
                  ) : o.acceptBy ? (
                    <p className="inline-flex items-center gap-1 text-xs text-amber-700" title={formatDateTime(o.acceptBy)}><Clock className="size-3" aria-hidden /> Accept {relativeDuration(o.acceptBy)}</p>
                  ) : null}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

function LowStockCard() {
  const q = useQuery({
    queryKey: sk.inventoryList({ lowStockOnly: true, pageSize: 6 }),
    queryFn: () => api<Paginated<InventoryItemView>>('/seller/inventory', { query: { lowStockOnly: true, pageSize: 6 } }),
  });
  return (
    <SectionCard
      title="Low stock alerts"
      description="Restock before these sell out"
      action={
        <Link href="/seller/inventory" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:underline">
          Inventory <ArrowRight className="size-4" />
        </Link>
      }
      bodyClassName="p-0 sm:p-0"
    >
      {q.isPending ? (
        <div className="space-y-2 p-4">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}</div>
      ) : q.isError ? (
        <div className="p-4"><ErrorState description={errorMessage(q.error)} onRetry={() => void q.refetch()} /></div>
      ) : q.data.items.length === 0 ? (
        <EmptyState icon={<Boxes />} title="Stock levels look healthy" description="Variants at or below their low-stock threshold will show up here." className="py-10" />
      ) : (
        <ul className="divide-y divide-gray-100">
          {q.data.items.map((v) => (
            <li key={v.variantId} className="flex items-center gap-3 px-4 py-3 sm:px-5">
              <SmartImage src={v.product.imageUrl} alt="" width={44} height={44} className="size-11 shrink-0 rounded-xl border border-gray-100 object-cover" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-navy-900">{v.product.title}</p>
                <p className="truncate text-xs text-gray-500">{[v.variantTitle, v.sku].filter(Boolean).join(' · ')}</p>
              </div>
              <span className={cn('rounded-full px-2.5 py-1 text-xs font-bold tabular-nums', v.stock === 0 ? 'bg-danger-50 text-danger-500' : 'bg-warning-50 text-amber-700')}>
                {v.stock === 0 ? 'Out of stock' : `${v.stock} left`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}
