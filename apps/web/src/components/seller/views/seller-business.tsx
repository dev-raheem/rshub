'use client';

import { formatINR, STATUS_LABELS, type Paginated } from '@rshub/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, ExternalLink, IndianRupee, Mail, Package, Percent, Phone, Plus, ShoppingBag, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/empty-state';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { SmartImage } from '@/components/ui/smart-image';
import { api, ApiError, errorMessage } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/utils';
import { useAdminMutation } from '@/components/admin/hooks/use-admin';
import { ConfirmDialog, useConfirm } from '@/components/admin/kit/confirm-dialog';
import { DataTable, type Column } from '@/components/admin/kit/data-table';
import { FilterBar, SearchFilter, TabFilter } from '@/components/admin/kit/filter-bar';
import { SingleImageUpload } from '@/components/admin/kit/image-uploader';
import { PageHeader } from '@/components/admin/kit/page-header';
import { PageSkeleton } from '@/components/admin/kit/page-skeleton';
import { DetailList, Panel } from '@/components/admin/kit/panel';
import { StatCard } from '@/components/admin/kit/stat-card';
import { StatusBadge } from '@/components/admin/kit/status-badge';
import { downloadFromApi } from '@/components/admin/lib/download';
import { FormDialog, money, usePaged, useDialog } from '@/components/admin/views/common';
import { DateRangePicker } from '../kit/date-range';
import { SalesChart, type SalesMetric } from '../kit/sales-chart';
import { lastNDays, type DayRange } from '../lib/dates';
import { COMMISSION_STATUS_LABELS, COUPON_STATUS_LABELS, PAYOUT_STATUS_LABELS, SELLER_STATUS_LABELS, BUSINESS_TYPE_LABELS } from '../lib/labels';
import { bpsToPercentInput, formatBps, paiseToRupeeInput, parsePercentToBps, parseRupeesToPaise, parseWholeNumber } from '../lib/money';
import { isoToLocalInput, localInputToIso } from '../lib/dates';
import { sk } from '../lib/keys';
import type { CommissionLineView, CouponView, SellerAnalytics, SellerCommissionReport, SellerPayout, SellerPayoutDetail } from '../lib/types';
import { useCurrentSeller } from '../shell/seller-context';

// ── Coupons ──────────────────────────────────────────────────────────────────
interface CouponDraft {
  id?: string;
  code: string;
  description: string;
  type: 'PERCENT' | 'FLAT';
  value: string;
  maxDiscount: string;
  minOrder: string;
  startsAt: string;
  endsAt: string;
  usageLimit: string;
  usagePerUser: string;
  firstOrderOnly: boolean;
  locked: boolean;
}

const emptyCoupon = (): CouponDraft => ({
  code: '', description: '', type: 'PERCENT', value: '10', maxDiscount: '', minOrder: '0', startsAt: '', endsAt: '', usageLimit: '', usagePerUser: '1', firstOrderOnly: false, locked: false,
});

function couponToDraft(c: CouponView): CouponDraft {
  return {
    id: c.id,
    code: c.code,
    description: c.description ?? '',
    type: c.type === 'FLAT' ? 'FLAT' : 'PERCENT',
    value: c.type === 'FLAT' ? paiseToRupeeInput(c.value) : bpsToPercentInput(c.value),
    maxDiscount: c.maxDiscountPaise != null ? paiseToRupeeInput(c.maxDiscountPaise) : '',
    minOrder: paiseToRupeeInput(c.minOrderPaise),
    startsAt: isoToLocalInput(c.startsAt),
    endsAt: isoToLocalInput(c.endsAt),
    usageLimit: c.usageLimit != null ? String(c.usageLimit) : '',
    usagePerUser: String(c.usagePerUser),
    firstOrderOnly: c.firstOrderOnly,
    locked: c.redemptionCount > 0,
  };
}

export function SellerCouponsView() {
  const list = usePaged<CouponView>('/seller/coupons', ['status', 'search'], 20);
  const dialog = useDialog<CouponDraft>();
  const confirm = useConfirm<CouponView>();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useAdminMutation<CouponDraft>({
    request: (d) => {
      const value = d.type === 'FLAT' ? parseRupeesToPaise(d.value) : parsePercentToBps(d.value);
      const body: Record<string, unknown> = {
        description: d.description.trim() || undefined,
        type: d.type,
        value: value ?? -1,
        maxDiscountPaise: d.type === 'PERCENT' && d.maxDiscount.trim() ? parseRupeesToPaise(d.maxDiscount) : null,
        minOrderPaise: parseRupeesToPaise(d.minOrder || '0') ?? 0,
        startsAt: localInputToIso(d.startsAt),
        endsAt: localInputToIso(d.endsAt),
        usageLimit: d.usageLimit.trim() ? parseWholeNumber(d.usageLimit) : null,
        usagePerUser: parseWholeNumber(d.usagePerUser) ?? 1,
        firstOrderOnly: d.firstOrderOnly,
      };
      if (!d.locked) body.code = d.code.trim().toUpperCase();
      return d.id ? { path: `/seller/coupons/${d.id}`, method: 'PATCH', body } : { path: '/seller/coupons', body };
    },
    success: (_r, d) => (d.id ? 'Coupon updated' : 'Coupon created'),
    onSuccess: () => {
      setErrors({});
      dialog.close();
    },
    onError: (e) => {
      setErrors(e instanceof ApiError ? e.fieldErrors() : {});
      toast.error(errorMessage(e));
    },
  });
  const deactivate = useAdminMutation<string>({
    request: (id) => ({ path: `/seller/coupons/${id}/deactivate` }),
    success: 'Coupon deactivated',
    onSuccess: () => confirm.close(),
  });
  const d = dialog.value;
  const setD = (patch: Partial<CouponDraft>) => d && dialog.open({ ...d, ...patch });
  const columns: Column<CouponView>[] = [
    {
      key: 'code',
      header: 'Coupon',
      primary: true,
      cell: (c) => (
        <div>
          <div className="font-mono font-bold text-brand-700">{c.code}</div>
          <div className="text-xs text-gray-500">{c.label}</div>
        </div>
      ),
    },
    { key: 'min', header: 'Min order', align: 'right', hideOnMobile: true, cell: (c) => money(c.minOrderPaise) },
    { key: 'used', header: 'Used', align: 'right', cell: (c) => `${c.redemptionCount}${c.usageLimit ? ` / ${c.usageLimit}` : ''}` },
    { key: 'valid', header: 'Valid till', hideOnMobile: true, cell: (c) => (c.endsAt ? formatDate(c.endsAt) : 'No end date') },
    { key: 'status', header: 'Status', cell: (c) => <StatusBadge status={c.status} label={COUPON_STATUS_LABELS[c.status]} /> },
  ];
  return (
    <div>
      <PageHeader
        title="Coupons"
        description="Seller-funded discounts on your own products. The discount is deducted from your settlement for those orders."
        actions={
          <Button onClick={() => { setErrors({}); dialog.open(emptyCoupon()); }}>
            <Plus className="size-4" /> New coupon
          </Button>
        }
      />
      <FilterBar keys={['status', 'search']}>
        <TabFilter param="status" options={[{ value: '', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'upcoming', label: 'Upcoming' }, { value: 'expired', label: 'Expired' }, { value: 'inactive', label: 'Inactive' }]} />
        <SearchFilter param="search" placeholder="Coupon code…" />
      </FilterBar>
      <DataTable
        caption="Coupons"
        rows={list.data?.items}
        columns={columns}
        rowKey={(c) => c.id}
        loading={list.isLoading}
        error={list.error}
        onRetry={() => list.refetch()}
        page={list.page}
        totalPages={list.data?.totalPages}
        total={list.data?.total}
        onPage={list.onPage}
        rowActions={(c) => [
          { label: 'Edit', onSelect: () => { setErrors({}); dialog.open(couponToDraft(c)); } },
          { label: 'Deactivate', danger: true, hidden: !c.isActive, onSelect: () => confirm.open(c) },
        ]}
        empty={{ title: 'No coupons yet', description: 'Create a coupon to run a promotion on your products.' }}
      />
      {d && (
        <FormDialog
          open
          onOpenChange={(o) => !o && dialog.close()}
          title={d.id ? `Edit ${d.code}` : 'New coupon'}
          description="Percent coupons can have a maximum discount. Codes are unique across RSHUB."
          submitLabel={d.id ? 'Save changes' : 'Create coupon'}
          loading={save.isPending}
          onSubmit={() => save.mutate(d)}
          size="lg"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Code" htmlFor="c-code" required error={errors.code} hint={d.locked ? 'Locked after the first redemption' : '3–32 letters or digits'}>
              <Input id="c-code" value={d.code} disabled={d.locked} onChange={(e) => setD({ code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} placeholder="DIWALI20" />
            </Field>
            <Field label="Type" htmlFor="c-type" required>
              <Select id="c-type" value={d.type} onChange={(e) => setD({ type: e.target.value as CouponDraft['type'] })}>
                <option value="PERCENT">Percentage off</option>
                <option value="FLAT">Flat amount off</option>
              </Select>
            </Field>
            <Field label={d.type === 'PERCENT' ? 'Discount (%)' : 'Discount (₹)'} htmlFor="c-value" required error={errors.value}>
              <Input id="c-value" inputMode="decimal" value={d.value} onChange={(e) => setD({ value: e.target.value })} />
            </Field>
            {d.type === 'PERCENT' && (
              <Field label="Maximum discount (₹)" htmlFor="c-max" error={errors.maxDiscountPaise} hint="Optional cap">
                <Input id="c-max" inputMode="decimal" value={d.maxDiscount} onChange={(e) => setD({ maxDiscount: e.target.value })} />
              </Field>
            )}
            <Field label="Minimum order (₹)" htmlFor="c-min" error={errors.minOrderPaise}>
              <Input id="c-min" inputMode="decimal" value={d.minOrder} onChange={(e) => setD({ minOrder: e.target.value })} />
            </Field>
            <Field label="Starts" htmlFor="c-start" error={errors.startsAt}>
              <Input id="c-start" type="datetime-local" value={d.startsAt} onChange={(e) => setD({ startsAt: e.target.value })} />
            </Field>
            <Field label="Ends" htmlFor="c-end" error={errors.endsAt}>
              <Input id="c-end" type="datetime-local" value={d.endsAt} onChange={(e) => setD({ endsAt: e.target.value })} />
            </Field>
            <Field label="Total uses" htmlFor="c-limit" error={errors.usageLimit} hint="Empty = unlimited">
              <Input id="c-limit" inputMode="numeric" value={d.usageLimit} onChange={(e) => setD({ usageLimit: e.target.value })} />
            </Field>
            <Field label="Uses per customer" htmlFor="c-per" error={errors.usagePerUser}>
              <Input id="c-per" inputMode="numeric" value={d.usagePerUser} onChange={(e) => setD({ usagePerUser: e.target.value })} />
            </Field>
            <Field label="Description" htmlFor="c-desc" error={errors.description} className="sm:col-span-2">
              <Textarea id="c-desc" rows={2} value={d.description} maxLength={300} onChange={(e) => setD({ description: e.target.value })} placeholder="Shown to customers in the offers list" />
            </Field>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" className="size-4 accent-brand-600" checked={d.firstOrderOnly} onChange={(e) => setD({ firstOrderOnly: e.target.checked })} />
              Only for a customer&apos;s first RSHUB order
            </label>
          </div>
        </FormDialog>
      )}
      <ConfirmDialog
        open={confirm.isOpen}
        onOpenChange={(o) => !o && confirm.close()}
        title={`Deactivate ${confirm.target?.code ?? ''}?`}
        description="Customers will no longer be able to apply this coupon. Orders already placed keep their discount."
        confirmLabel="Deactivate"
        loading={deactivate.isPending}
        onConfirm={() => confirm.target && deactivate.mutate(confirm.target.id)}
      />
    </div>
  );
}

// ── Analytics ────────────────────────────────────────────────────────────────
export function SellerAnalyticsView() {
  const [range, setRange] = useState<DayRange>(() => lastNDays(30));
  const [metric, setMetric] = useState<SalesMetric>('revenuePaise');
  const q = useQuery({ queryKey: sk.analytics(range), queryFn: () => api<SellerAnalytics>('/seller/analytics', { query: { from: range.from, to: range.to } }), placeholderData: (p) => p });
  const a = q.data;
  return (
    <div>
      <PageHeader title="Analytics" description="Sales performance of your store, in Indian Standard Time." actions={<DateRangePicker value={range} onChange={setRange} />} />
      {q.isError && !a ? (
        <ErrorState title="Couldn’t load analytics" description={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {a ? (
              <>
                <StatCard label="Revenue" value={formatINR(a.totals.revenuePaise)} icon={<IndianRupee className="size-4" />} />
                <StatCard label="Orders" value={a.totals.orders.toLocaleString('en-IN')} icon={<ShoppingBag className="size-4" />} />
                <StatCard label="Units sold" value={a.totals.units.toLocaleString('en-IN')} icon={<Package className="size-4" />} />
                <StatCard label="Average order value" value={formatINR(a.totals.averageOrderValuePaise)} icon={<Percent className="size-4" />} />
              </>
            ) : (
              Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28 rounded-2xl" />)
            )}
          </div>
          <Panel
            title="Sales trend"
            action={
              <div className="flex gap-1 rounded-lg bg-gray-100 p-1 text-xs font-semibold">
                {(['revenuePaise', 'orders', 'units'] as const).map((m) => (
                  <button key={m} type="button" onClick={() => setMetric(m)} className={`rounded-md px-2.5 py-1 ${metric === m ? 'bg-white text-navy-900 shadow-sm' : 'text-gray-500'}`} aria-pressed={metric === m}>
                    {m === 'revenuePaise' ? 'Revenue' : m === 'orders' ? 'Orders' : 'Units'}
                  </button>
                ))}
              </div>
            }
          >
            {a ? <SalesChart data={a.series} metric={metric} /> : <Skeleton className="h-64" />}
          </Panel>
          <div className="grid gap-5 lg:grid-cols-3">
            <Panel title="Top products" className="lg:col-span-2">
              {!a ? (
                <Skeleton className="h-48" />
              ) : a.topProducts.length === 0 ? (
                <p className="py-8 text-center text-sm text-gray-500">No sales in this period.</p>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {a.topProducts.map((p, i) => (
                    <li key={p.productId} className="flex items-center gap-3 py-2.5">
                      <span className="w-5 text-sm font-bold text-gray-400">{i + 1}</span>
                      <div className="relative size-11 shrink-0 overflow-hidden rounded-lg border border-gray-100 bg-gray-50">
                        <SmartImage src={p.imageUrl} alt={p.title} fill sizes="44px" className="object-contain" />
                      </div>
                      <Link href={`/p/${p.slug}`} className="min-w-0 flex-1 truncate text-sm font-medium text-navy-900 hover:text-brand-700">
                        {p.title}
                      </Link>
                      <div className="text-right text-sm">
                        <div className="font-semibold">{formatINR(p.revenuePaise)}</div>
                        <div className="text-xs text-gray-500">{p.units} units</div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <div className="space-y-5">
              <Panel title="Orders by status">
                {!a ? (
                  <Skeleton className="h-32" />
                ) : a.ordersByStatus.length === 0 ? (
                  <p className="text-sm text-gray-500">No orders in this period.</p>
                ) : (
                  <ul className="space-y-2 text-sm">
                    {a.ordersByStatus.map((s) => (
                      <li key={s.status} className="flex items-center justify-between">
                        <StatusBadge status={s.status} label={STATUS_LABELS[s.status]} />
                        <span className="font-semibold">{s.orders}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
              <Panel title="Quality">
                {a ? (
                  <DetailList
                    items={[
                      { label: 'Return rate', value: `${formatBps(a.returns.rateBps)} (${a.returns.returnedItems}/${a.returns.deliveredItems} items)` },
                      { label: 'Cancellation rate', value: `${formatBps(a.cancellations.rateBps)} (${a.cancellations.cancelledItems}/${a.cancellations.totalItems} items)` },
                    ]}
                  />
                ) : (
                  <Skeleton className="h-16" />
                )}
              </Panel>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Commissions ──────────────────────────────────────────────────────────────
export function SellerCommissionsView() {
  const [range, setRange] = useState<DayRange>(() => lastNDays(30));
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const report = useQuery({ queryKey: sk.commissionReport(range), queryFn: () => api<SellerCommissionReport>('/seller/commission-report', { query: { from: range.from, to: range.to } }) });
  const lines = useQuery({
    queryKey: sk.commissions({ ...range, status, page }),
    queryFn: () => api<Paginated<CommissionLineView>>('/seller/commissions', { query: { from: range.from, to: range.to, status, page, pageSize: 20 } }),
    placeholderData: (p) => p,
  });
  const t = report.data?.totals;
  const columns: Column<CommissionLineView>[] = [
    { key: 'order', header: 'Order', primary: true, cell: (l) => <div><div className="font-semibold text-brand-700">{l.orderNumber}</div><div className="text-xs text-gray-500">{formatDate(l.createdAt)}</div></div> },
    { key: 'item', header: 'Item', cell: (l) => <div className="max-w-xs truncate">{l.itemTitle}{l.variantTitle ? ` · ${l.variantTitle}` : ''} ×{l.quantity}</div> },
    { key: 'gross', header: 'Sale', align: 'right', cell: (l) => money(l.grossPaise) },
    { key: 'fee', header: 'Commission', align: 'right', hideOnMobile: true, cell: (l) => <span title={`${formatBps(l.rateBps)} + fees + GST`}>{money(l.commissionPaise + l.fixedFeePaise + l.gstOnFeesPaise)}</span> },
    { key: 'tax', header: 'TCS + TDS', align: 'right', hideOnMobile: true, cell: (l) => money(l.tcsPaise + l.tdsPaise) },
    { key: 'net', header: 'You get', align: 'right', cell: (l) => <span className="font-semibold">{money(l.netPayablePaise)}</span> },
    { key: 'status', header: 'Status', cell: (l) => <StatusBadge status={l.status} label={COMMISSION_STATUS_LABELS[l.status]} /> },
  ];
  return (
    <div>
      <PageHeader
        title="Commissions & settlements"
        description="Each delivered item becomes payable after its return window closes. Rates are fixed when the order is confirmed."
        actions={
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <DateRangePicker value={range} onChange={(r) => { setRange(r); setPage(1); }} />
            <Button variant="outline" onClick={() => downloadFromApi(`/seller/commission-report?from=${range.from}&to=${range.to}&format=csv`, `rshub-commissions-${range.from}-${range.to}.csv`).catch((e) => toast.error(errorMessage(e)))}>
              <Download className="size-4" /> CSV
            </Button>
          </div>
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {t ? (
          <>
            <StatCard label="Gross sales" value={formatINR(t.grossPaise)} hint={`${t.count} items`} />
            <StatCard label="Commission + fees" value={formatINR(t.commissionPaise + t.fixedFeePaise)} hint={`+ GST ${formatINR(t.gstOnFeesPaise)}`} />
            <StatCard label="TCS + TDS withheld" value={formatINR(t.tcsPaise + t.tdsPaise)} hint="Claimable in your returns" />
            <StatCard label="Net payable" value={formatINR(t.netPayablePaise)} />
          </>
        ) : (
          Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28 rounded-2xl" />)
        )}
      </div>
      <div className="mb-3 flex flex-wrap gap-1">
        {['', 'PENDING', 'ELIGIBLE', 'IN_PAYOUT', 'PAID', 'REVERSED'].map((s) => (
          <button key={s} type="button" onClick={() => { setStatus(s); setPage(1); }} aria-pressed={status === s} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${status === s ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
            {s ? COMMISSION_STATUS_LABELS[s as keyof typeof COMMISSION_STATUS_LABELS] : 'All'}
          </button>
        ))}
      </div>
      <DataTable
        caption="Commission lines"
        rows={lines.data?.items}
        columns={columns}
        rowKey={(l) => l.id}
        loading={lines.isLoading}
        error={lines.error}
        onRetry={() => lines.refetch()}
        page={page}
        totalPages={lines.data?.totalPages}
        total={lines.data?.total}
        onPage={setPage}
        empty={{ title: 'No settlement lines in this period', description: 'Lines appear when your orders are confirmed.' }}
      />
    </div>
  );
}

// ── Payouts ──────────────────────────────────────────────────────────────────
export function SellerPayoutsView() {
  const list = usePaged<SellerPayout>('/seller/payouts', ['status'], 20);
  const columns: Column<SellerPayout>[] = [
    { key: 'ref', header: 'Payout', primary: true, cell: (p) => <div><div className="font-semibold text-brand-700">{p.reference}</div><div className="text-xs text-gray-500">{formatDate(p.periodStart)} – {formatDate(p.periodEnd)}</div></div> },
    { key: 'items', header: 'Items', align: 'right', hideOnMobile: true, cell: (p) => p.itemCount },
    { key: 'gross', header: 'Gross', align: 'right', hideOnMobile: true, cell: (p) => money(p.grossPaise) },
    { key: 'net', header: 'Net paid', align: 'right', cell: (p) => <span className="font-semibold">{money(p.netPaise)}</span> },
    { key: 'utr', header: 'UTR', hideOnMobile: true, cell: (p) => p.utrReference ?? '—' },
    { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} label={PAYOUT_STATUS_LABELS[p.status]} /> },
  ];
  return (
    <div>
      <PageHeader title="Payouts" description="Settlements to your registered bank account. Approved payouts are paid by bank transfer; the UTR appears once paid." />
      <FilterBar keys={['status']}>
        <TabFilter param="status" options={[{ value: '', label: 'All' }, { value: 'PENDING_APPROVAL', label: 'Processing' }, { value: 'APPROVED', label: 'Approved' }, { value: 'PAID', label: 'Paid' }, { value: 'CANCELLED', label: 'Cancelled' }]} />
      </FilterBar>
      <DataTable
        caption="Payouts"
        rows={list.data?.items}
        columns={columns}
        rowKey={(p) => p.id}
        rowHref={(p) => `/seller/payouts/${p.id}`}
        loading={list.isLoading}
        error={list.error}
        onRetry={() => list.refetch()}
        page={list.page}
        totalPages={list.data?.totalPages}
        total={list.data?.total}
        onPage={list.onPage}
        empty={{ title: 'No payouts yet', description: 'Payouts are created by RSHUB finance once your delivered items clear the return window.' }}
      />
    </div>
  );
}

export function SellerPayoutDetailView({ id }: { id: string }) {
  const q = useQuery({ queryKey: sk.payout(id), queryFn: () => api<SellerPayoutDetail>(`/seller/payouts/${id}`) });
  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <ErrorState title="Couldn’t load this payout" description={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const p = q.data;
  return (
    <div>
      <PageHeader back={{ href: '/seller/payouts', label: 'Payouts' }} title={`Payout ${p.reference}`} description={`${formatDate(p.periodStart)} – ${formatDate(p.periodEnd)} · ${p.itemCount} items`} meta={<StatusBadge status={p.status} label={PAYOUT_STATUS_LABELS[p.status]} />} />
      <div className="mb-5 grid gap-5 lg:grid-cols-3">
        <Panel title="Summary" className="lg:col-span-2">
          <DetailList
            cols={2}
            items={[
              { label: 'Gross sales', value: money(p.grossPaise) },
              { label: 'Commission', value: `− ${money(p.commissionPaise)}` },
              { label: 'Fees + GST', value: `− ${money(p.feesPaise)}` },
              { label: 'TCS + TDS', value: `− ${money(p.taxesPaise)}` },
              { label: 'Net payout', value: <strong className="text-lg">{money(p.netPaise)}</strong> },
              { label: 'Paid on', value: p.paidAt ? formatDateTime(p.paidAt) : '—' },
              { label: 'Bank UTR', value: p.utrReference ?? '—' },
              { label: 'Notes', value: p.notes ?? '—', hidden: !p.notes },
            ]}
          />
        </Panel>
        <Panel title="Paid to">
          <DetailList items={[{ label: 'Account holder', value: p.bank.accountHolder }, { label: 'Account', value: p.bank.accountNumberMasked }, { label: 'IFSC', value: p.bank.ifsc }, { label: 'Bank', value: p.bank.bankName }]} />
        </Panel>
      </div>
      <DataTable
        caption="Payout lines"
        rows={p.lines}
        columns={[
          { key: 'order', header: 'Order', primary: true, cell: (l) => l.orderNumber },
          { key: 'item', header: 'Item', cell: (l) => <span className="line-clamp-1">{l.itemTitle} ×{l.quantity}</span> },
          { key: 'gross', header: 'Sale', align: 'right', cell: (l) => money(l.grossPaise) },
          { key: 'net', header: 'Net', align: 'right', cell: (l) => <strong>{money(l.netPayablePaise)}</strong> },
        ]}
        rowKey={(l) => l.id}
        empty={{ title: 'No lines' }}
      />
    </div>
  );
}

// ── Store profile ────────────────────────────────────────────────────────────
export function SellerProfileView() {
  const seller = useCurrentSeller();
  const qc = useQueryClient();
  const [form, setForm] = useState({
    storeName: seller.storeName,
    description: seller.description ?? '',
    logoUrl: seller.logoUrl,
    bannerUrl: seller.bannerUrl,
    supportEmail: seller.supportEmail ?? '',
    supportPhone: seller.supportPhone ?? '',
    returnPolicy: seller.returnPolicy ?? '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      await api('/seller/profile', {
        method: 'PATCH',
        body: {
          storeName: form.storeName.trim(),
          description: form.description.trim(),
          logoUrl: form.logoUrl,
          bannerUrl: form.bannerUrl,
          ...(form.supportEmail.trim() ? { supportEmail: form.supportEmail.trim() } : {}),
          ...(form.supportPhone.trim() ? { supportPhone: form.supportPhone.trim() } : {}),
          returnPolicy: form.returnPolicy.trim(),
        },
      });
      setErrors({});
      await qc.invalidateQueries({ queryKey: sk.me });
      toast.success('Store profile saved');
    } catch (e) {
      setErrors(e instanceof ApiError ? e.fieldErrors() : {});
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div>
      <PageHeader
        title="Store profile"
        description="How your store appears to customers on RSHUB."
        actions={
          seller.status === 'APPROVED' ? (
            <Button variant="outline" asChild>
              <Link href={`/store/${seller.slug}`} target="_blank">
                <ExternalLink className="size-4" /> View store
              </Link>
            </Button>
          ) : undefined
        }
      />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Panel title="Branding">
            <div className="grid gap-5 sm:grid-cols-[180px_1fr]">
              <SingleImageUpload value={form.logoUrl} onChange={(v) => setForm((f) => ({ ...f, logoUrl: v }))} purpose="store" label="Store logo" />
              <SingleImageUpload value={form.bannerUrl} onChange={(v) => setForm((f) => ({ ...f, bannerUrl: v }))} purpose="store" label="Store banner" aspect="aspect-[3/1]" />
            </div>
          </Panel>
          <Panel title="Details">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Store name" htmlFor="p-name" required error={errors.storeName} className="sm:col-span-2">
                <Input id="p-name" value={form.storeName} maxLength={80} onChange={(e) => setForm((f) => ({ ...f, storeName: e.target.value }))} />
              </Field>
              <Field label="About your store" htmlFor="p-desc" error={errors.description} className="sm:col-span-2">
                <Textarea id="p-desc" rows={4} value={form.description} maxLength={2000} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
              </Field>
              <Field label="Support email" htmlFor="p-email" error={errors.supportEmail}>
                <Input id="p-email" type="email" value={form.supportEmail} leftIcon={<Mail className="size-4" />} onChange={(e) => setForm((f) => ({ ...f, supportEmail: e.target.value }))} />
              </Field>
              <Field label="Support phone" htmlFor="p-phone" error={errors.supportPhone}>
                <Input id="p-phone" inputMode="tel" value={form.supportPhone} leftIcon={<Phone className="size-4" />} onChange={(e) => setForm((f) => ({ ...f, supportPhone: e.target.value }))} />
              </Field>
              <Field label="Return policy" htmlFor="p-returns" error={errors.returnPolicy} className="sm:col-span-2" hint="Shown on your store page in addition to RSHUB's standard return rules">
                <Textarea id="p-returns" rows={3} value={form.returnPolicy} maxLength={2000} onChange={(e) => setForm((f) => ({ ...f, returnPolicy: e.target.value }))} />
              </Field>
            </div>
            <div className="mt-5 flex justify-end">
              <Button loading={saving} onClick={() => void save()}>
                Save profile
              </Button>
            </div>
          </Panel>
        </div>
        <div className="space-y-5">
          <Panel title="Business & KYC">
            <DetailList
              items={[
                { label: 'Status', value: <StatusBadge status={seller.status} label={SELLER_STATUS_LABELS[seller.status]} /> },
                { label: 'Legal name', value: seller.legalName },
                { label: 'Business type', value: BUSINESS_TYPE_LABELS[seller.businessType] },
                { label: 'GSTIN', value: seller.gstin ?? 'Not registered' },
                { label: 'PAN', value: seller.panMasked },
                { label: 'Pickup', value: `${seller.pickupAddress.city}, ${seller.pickupAddress.state} ${seller.pickupAddress.pincode}` },
              ]}
            />
          </Panel>
          <Panel title="Bank account">
            <DetailList items={[{ label: 'Holder', value: seller.bank.accountHolder }, { label: 'Account', value: seller.bank.accountNumberMasked }, { label: 'IFSC', value: seller.bank.ifsc }, { label: 'Bank', value: seller.bank.bankName }]} />
            <p className="mt-3 text-xs text-gray-500">To change your bank account after approval, contact seller support — changes are verified by RSHUB finance.</p>
          </Panel>
        </div>
      </div>
    </div>
  );
}

// ── Help ─────────────────────────────────────────────────────────────────────
const SELLER_FAQ: { q: string; a: string }[] = [
  { q: 'How long does product approval take?', a: 'Our catalogue team reviews new listings and content changes within 24 hours on working days. Price and stock changes apply instantly and are not reviewed.' },
  { q: 'When do I get paid?', a: 'Each delivered item becomes eligible once its return window closes. RSHUB finance batches eligible items into payouts, which are approved and paid by bank transfer to your registered account. The UTR appears on the payout.' },
  { q: 'What is deducted from my settlement?', a: 'Marketplace commission (by category or a rate agreed for your store), any fixed fee, 18% GST on those fees, and statutory TCS (GST, section 52) and TDS (income tax, section 194-O). TCS and TDS are deposited against your GSTIN/PAN and can be claimed in your returns.' },
  { q: 'How fast must I ship?', a: 'Accept new orders within 24 hours, then pack and ship. Late acceptance is highlighted in your Orders list and can affect your store rating.' },
  { q: 'How do returns work?', a: 'Customers can request returns within the product’s return window. You approve or reject (with a reason), the item is picked up, and once you mark it received the customer is refunded and the commission line is reversed.' },
  { q: 'Who issues the GST invoice?', a: 'RSHUB generates a GST tax invoice in your name when you mark an order packed. Download it from the order page and include a copy in the package.' },
];

export function SellerHelpView() {
  return (
    <div>
      <PageHeader title="Seller help" description="Answers to common questions. For anything else, raise a ticket and our seller support team will get back within one working day." />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          {SELLER_FAQ.map((f) => (
            <details key={f.q} className="group rounded-2xl border border-gray-200 bg-white p-4 open:shadow-card">
              <summary className="cursor-pointer list-none font-semibold text-navy-900 marker:hidden">
                <span className="flex items-center justify-between gap-3">
                  {f.q}
                  <span className="text-brand-600 transition-transform group-open:rotate-45" aria-hidden>
                    +
                  </span>
                </span>
              </summary>
              <p className="mt-2 text-sm leading-relaxed text-gray-600">{f.a}</p>
            </details>
          ))}
        </div>
        <Panel title="Contact seller support">
          <p className="text-sm text-gray-600">Raise a ticket for payouts, KYC, order or catalogue issues. Include the order number or product ID.</p>
          <Button className="mt-4" fullWidth asChild>
            <Link href="/support/tickets/new">
              <Undo2 className="size-4 rotate-180" /> Raise a ticket
            </Link>
          </Button>
        </Panel>
      </div>
    </div>
  );
}
