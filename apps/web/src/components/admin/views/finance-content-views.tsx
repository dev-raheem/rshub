'use client';

import { formatINR, type AiChatResponse } from '@rshub/shared';
import { ArrowDown, ArrowUp, Ban, Check, Download, Eye, EyeOff, Pencil, Plus, Send, Sparkles, Trash2, Wallet, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { Stars } from '@/components/ui/rating';
import { api, errorMessage } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/utils';
import { useAdminMutation, useAdminQuery } from '../hooks/use-admin';
import { ConfirmDialog, useConfirm } from '../kit/confirm-dialog';
import { DataTable, type Column } from '../kit/data-table';
import { DateRangeFilter, FilterBar, SearchFilter, SelectFilter, TabFilter } from '../kit/filter-bar';
import { SingleImageUpload } from '../kit/image-uploader';
import { PageHeader } from '../kit/page-header';
import { Panel } from '../kit/panel';
import { StatCard } from '../kit/stat-card';
import { StatusBadge } from '../kit/status-badge';
import { Switch } from '../kit/switch';
import { CategorySelect, SellerSelect } from '../kit/pickers';
import { downloadFromApi } from '../lib/download';
import { humanize, percentToBps, rupeesInputToPaise } from '../lib/format';
import type {
  AdminBannerView,
  AdminHomeSectionView,
  AdminPayoutView,
  AdminReviewView,
  AiPendingActionView,
  CommissionLineView,
  CommissionRuleView,
  EligibleSellerSummary,
  NewsletterSubscriberView,
  PlatformCommissionSummary,
} from '../lib/types';
import { FormDialog, money, Thumb, TitleCell, useDialog, usePaged } from './common';

// ── Commission rules ─────────────────────────────────────────────────────────
export function CommissionRulesView() {
  const list = usePaged<CommissionRuleView>('/admin/commission-rules', ['scope', 'isActive'], 50);
  const dlg = useDialog<true>();
  const del = useConfirm<CommissionRuleView>();
  const [f, setF] = useState({ scope: 'CATEGORY', categoryId: '', sellerId: '', rate: '10', fixedFee: '0', note: '' });
  const save = useAdminMutation<void>({
    request: () => ({
      path: '/admin/commission-rules',
      body: {
        scope: f.scope,
        categoryId: ['CATEGORY', 'SELLER_CATEGORY'].includes(f.scope) ? f.categoryId : undefined,
        sellerId: ['SELLER', 'SELLER_CATEGORY'].includes(f.scope) ? f.sellerId : undefined,
        rateBps: percentToBps(f.rate) ?? 0,
        fixedFeePaise: rupeesInputToPaise(f.fixedFee || '0') ?? 0,
        note: f.note || undefined,
      },
    }),
    success: 'Commission rule created',
    onSuccess: () => dlg.close(),
  });
  const remove = useAdminMutation<string>({ request: (id) => ({ path: `/admin/commission-rules/${id}`, method: 'DELETE' }), success: 'Rule deactivated', onSuccess: () => del.close() });
  const columns: Column<CommissionRuleView>[] = [
    { key: 'scope', header: 'Applies to', primary: true, cell: (r) => <TitleCell title={humanize(r.scope)} subtitle={[r.sellerName, r.categoryName].filter(Boolean).join(' · ') || 'All sellers and categories'} /> },
    { key: 'rate', header: 'Commission', align: 'right', cell: (r) => <span className="font-semibold">{r.rateBps / 100}%</span> },
    { key: 'fee', header: 'Fixed fee', align: 'right', cell: (r) => money(r.fixedFeePaise) },
    { key: 'note', header: 'Note', hideOnMobile: true, cell: (r) => <span className="text-gray-600">{r.note ?? '—'}</span> },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.isActive ? 'ACTIVE' : 'INACTIVE'} label={r.isActive ? 'Active' : 'Inactive'} /> },
  ];
  return (
    <div>
      <PageHeader
        title="Commission rules"
        description="Precedence: seller + category › seller › category (deepest) › platform default. Rates are frozen on each order item at confirmation."
        actions={
          <Button variant="secondary" onClick={() => { setF({ scope: 'CATEGORY', categoryId: '', sellerId: '', rate: '10', fixedFee: '0', note: '' }); dlg.open(true); }}>
            <Plus className="size-4" /> New rule
          </Button>
        }
      />
      <FilterBar keys={['scope']}>
        <SelectFilter param="scope" label="Scope" options={['DEFAULT', 'CATEGORY', 'SELLER', 'SELLER_CATEGORY'].map((s) => ({ value: s, label: humanize(s) }))} allLabel="All scopes" />
      </FilterBar>
      <DataTable caption="Commission rules" rows={list.data?.items} columns={columns} rowKey={(r) => r.id} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} page={list.page} totalPages={list.data?.totalPages} onPage={list.onPage} empty={{ title: 'No rules' }} rowActions={(r) => [{ label: 'Deactivate', icon: <Ban />, danger: true, onSelect: () => del.open(r), hidden: !r.isActive }]} />
      <FormDialog open={dlg.isOpen} onOpenChange={(v) => !v && dlg.close()} title="New commission rule" loading={save.isPending} onSubmit={() => save.mutate()}>
        <Field label="Scope" htmlFor="cr-scope">
          <Select id="cr-scope" value={f.scope} onChange={(e) => setF({ ...f, scope: e.target.value })}>
            <option value="DEFAULT">Platform default</option>
            <option value="CATEGORY">Category</option>
            <option value="SELLER">Seller</option>
            <option value="SELLER_CATEGORY">Seller + category</option>
          </Select>
        </Field>
        {['CATEGORY', 'SELLER_CATEGORY'].includes(f.scope) && (
          <Field label="Category" htmlFor="cr-cat">
            <CategorySelect id="cr-cat" value={f.categoryId} onChange={(v: string) => setF({ ...f, categoryId: v })} />
          </Field>
        )}
        {['SELLER', 'SELLER_CATEGORY'].includes(f.scope) && (
          <Field label="Seller" htmlFor="cr-seller">
            <SellerSelect id="cr-seller" value={f.sellerId} onChange={(v) => setF({ ...f, sellerId: v })} />
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Commission (%)" htmlFor="cr-rate" required>
            <Input id="cr-rate" inputMode="decimal" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} />
          </Field>
          <Field label="Fixed fee per item (₹)" htmlFor="cr-fee">
            <Input id="cr-fee" inputMode="decimal" value={f.fixedFee} onChange={(e) => setF({ ...f, fixedFee: e.target.value })} />
          </Field>
        </div>
        <Field label="Note" htmlFor="cr-note">
          <Input id="cr-note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </Field>
      </FormDialog>
      <ConfirmDialog open={del.isOpen} onOpenChange={(v) => !v && del.close()} title="Deactivate rule?" description="Existing order commissions are not changed." confirmLabel="Deactivate" loading={remove.isPending} onConfirm={() => del.target && remove.mutate(del.target.id)} />
    </div>
  );
}

// ── Commissions ──────────────────────────────────────────────────────────────
export function CommissionsView() {
  const list = usePaged<CommissionLineView>('/admin/commissions', ['status', 'sellerId', 'from', 'to'], 25);
  const summary = useAdminQuery<PlatformCommissionSummary>('/admin/commissions/summary');
  const columns: Column<CommissionLineView>[] = [
    { key: 'item', header: 'Order item', primary: true, cell: (c) => <TitleCell title={c.itemTitle} subtitle={`${c.orderNumber} · ${c.sellerName}`} /> },
    { key: 'gross', header: 'Gross', align: 'right', cell: (c) => money(c.grossPaise) },
    { key: 'comm', header: 'Commission', align: 'right', cell: (c) => `${money(c.commissionPaise)} (${c.rateBps / 100}%)` },
    { key: 'tax', header: 'GST / TCS / TDS', align: 'right', hideOnMobile: true, cell: (c) => `${money(c.gstOnFeesPaise)} / ${money(c.tcsPaise)} / ${money(c.tdsPaise)}` },
    { key: 'net', header: 'Seller payable', align: 'right', cell: (c) => <span className="font-semibold">{money(c.netPayablePaise)}</span> },
    { key: 'status', header: 'Status', cell: (c) => <StatusBadge status={c.status} /> },
  ];
  const s = summary.data;
  return (
    <div>
      <PageHeader title="Commissions" description="Commission earned on every order item, with GST on fees and statutory TCS/TDS." />
      {s && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Platform revenue" value={formatINR(s.platformRevenuePaise)} />
          <StatCard label="GST on fees" value={formatINR(s.gstOnFeesPaise)} />
          <StatCard label="TCS collected" value={formatINR(s.tcsCollectedPaise)} />
          <StatCard label="TDS deducted" value={formatINR(s.tdsCollectedPaise)} />
        </div>
      )}
      <FilterBar keys={['status', 'sellerId', 'from', 'to']}>
        <TabFilter param="status" options={[{ value: '', label: 'All' }, { value: 'PENDING', label: 'Pending' }, { value: 'ELIGIBLE', label: 'Eligible' }, { value: 'IN_PAYOUT', label: 'In payout' }, { value: 'PAID', label: 'Paid' }, { value: 'REVERSED', label: 'Reversed' }]} />
        <DateRangeFilter />
      </FilterBar>
      <DataTable caption="Commissions" rows={list.data?.items} columns={columns} rowKey={(c) => c.id} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} page={list.page} totalPages={list.data?.totalPages} total={list.data?.total} onPage={list.onPage} empty={{ title: 'No commissions yet' }} />
    </div>
  );
}

// ── Payouts (maker–checker) ──────────────────────────────────────────────────
export function PayoutsView() {
  const eligible = useAdminQuery<{ items: EligibleSellerSummary[] }>('/admin/payouts/eligible', { pageSize: 50 });
  const list = usePaged<AdminPayoutView>('/admin/payouts', ['status'], 20);
  const paid = useDialog<AdminPayoutView>();
  const cancel = useConfirm<AdminPayoutView>();
  const [utr, setUtr] = useState('');
  const create = useAdminMutation<string>({ request: (sellerId) => ({ path: '/admin/payouts', body: { sellerId } }), success: 'Payout created — waiting for approval by a different admin' });
  const approve = useAdminMutation<string>({ request: (id) => ({ path: `/admin/payouts/${id}/approve` }), success: 'Payout approved' });
  const markPaid = useAdminMutation<{ id: string }>({ request: (v) => ({ path: `/admin/payouts/${v.id}/mark-paid`, body: { utrReference: utr } }), success: 'Payout marked as paid', onSuccess: () => paid.close() });
  const cancelM = useAdminMutation<{ id: string; reason: string }>({ request: (v) => ({ path: `/admin/payouts/${v.id}/cancel`, body: { reason: v.reason } }), success: 'Payout cancelled', onSuccess: () => cancel.close() });
  const columns: Column<AdminPayoutView>[] = [
    { key: 'ref', header: 'Payout', primary: true, cell: (p) => <TitleCell title={p.reference} subtitle={`${p.sellerName} · ${p.itemCount} items`} /> },
    { key: 'net', header: 'Net payable', align: 'right', cell: (p) => <span className="font-semibold">{formatINR(p.netPaise)}</span> },
    { key: 'by', header: 'Created / approved by', hideOnMobile: true, cell: (p) => `${p.createdBy?.name ?? '—'} / ${p.approvedBy?.name ?? '—'}` },
    { key: 'utr', header: 'UTR', hideOnMobile: true, cell: (p) => p.utrReference ?? '—' },
    { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} /> },
  ];
  return (
    <div className="space-y-8">
      <PageHeader title="Payouts" description="Settle sellers after the return window. One admin creates a payout, a different admin approves it, then it is marked paid with the bank UTR." />
      <Panel title="Ready to settle" description="Eligible commissions grouped by seller.">
        {eligible.isLoading ? (
          <p className="text-sm text-gray-500">Loading…</p>
        ) : (eligible.data?.items ?? []).length === 0 ? (
          <p className="text-sm text-gray-500">No eligible settlements right now. Items become eligible after delivery plus the return window.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {eligible.data!.items.map((e) => (
              <li key={e.sellerId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <TitleCell title={e.sellerName} subtitle={`${e.count} items · gross ${formatINR(e.grossPaise)} · commission ${formatINR(e.commissionPaise)}`} />
                <div className="flex items-center gap-3">
                  <span className="font-bold">{formatINR(e.netPaise)}</span>
                  <Button size="sm" variant="secondary" disabled={!e.payable} loading={create.isPending && create.variables === e.sellerId} onClick={() => create.mutate(e.sellerId)}>
                    <Wallet className="size-4" /> Create payout
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <div>
        <FilterBar keys={['status']}>
          <TabFilter param="status" options={[{ value: '', label: 'All' }, { value: 'PENDING_APPROVAL', label: 'Awaiting approval' }, { value: 'APPROVED', label: 'Approved' }, { value: 'PAID', label: 'Paid' }, { value: 'CANCELLED', label: 'Cancelled' }]} />
        </FilterBar>
        <DataTable
          caption="Payouts"
          rows={list.data?.items}
          columns={columns}
          rowKey={(p) => p.id}
          loading={list.isLoading}
          error={list.error}
          onRetry={() => list.refetch()}
          page={list.page}
          totalPages={list.data?.totalPages}
          onPage={list.onPage}
          empty={{ title: 'No payouts yet' }}
          rowActions={(p) => [
            { label: 'Approve', icon: <Check />, onSelect: () => approve.mutate(p.id), hidden: p.status !== 'PENDING_APPROVAL' },
            { label: 'Mark paid (UTR)', icon: <Wallet />, onSelect: () => { setUtr(''); paid.open(p); }, hidden: p.status !== 'APPROVED' },
            { label: 'Export CSV', icon: <Download />, onSelect: () => downloadFromApi(`/admin/payouts/${p.id}/export.csv`, `${p.reference}.csv`) },
            { label: 'Cancel', icon: <X />, danger: true, onSelect: () => cancel.open(p), hidden: p.status === 'PAID' || p.status === 'CANCELLED' },
          ]}
        />
      </div>
      <FormDialog open={paid.isOpen} onOpenChange={(v) => !v && paid.close()} title="Mark payout paid" description={paid.value ? `${paid.value.reference} · ${formatINR(paid.value.netPaise)} to ${paid.value.sellerName}` : undefined} submitLabel="Mark paid" loading={markPaid.isPending} onSubmit={() => paid.value && markPaid.mutate({ id: paid.value.id })}>
        <Field label="Bank UTR / transaction reference" htmlFor="po-utr" required>
          <Input id="po-utr" value={utr} onChange={(e) => setUtr(e.target.value)} />
        </Field>
      </FormDialog>
      <ConfirmDialog open={cancel.isOpen} onOpenChange={(v) => !v && cancel.close()} title="Cancel payout?" description="Its commissions return to Eligible and can be included in a new payout." confirmLabel="Cancel payout" reason={{ label: 'Reason' }} loading={cancelM.isPending} onConfirm={(reason) => cancel.target && cancelM.mutate({ id: cancel.target.id, reason })} />
    </div>
  );
}

// ── Banners ──────────────────────────────────────────────────────────────────
interface BannerForm {
  id?: string;
  title: string;
  subtitle: string;
  imageUrl: string | null;
  mobileImageUrl: string | null;
  linkUrl: string;
  ctaLabel: string;
  placement: string;
  isActive: boolean;
}

export function BannersView() {
  const q = useAdminQuery<AdminBannerView[]>('/admin/banners');
  const dlg = useDialog<true>();
  const del = useConfirm<AdminBannerView>();
  const [f, setF] = useState<BannerForm>({ title: '', subtitle: '', imageUrl: null, mobileImageUrl: null, linkUrl: '', ctaLabel: '', placement: 'HOME_HERO', isActive: true });
  const save = useAdminMutation<void>({
    request: () => ({
      path: f.id ? `/admin/banners/${f.id}` : '/admin/banners',
      method: f.id ? 'PATCH' : 'POST',
      body: { title: f.title, subtitle: f.subtitle || null, imageUrl: f.imageUrl, mobileImageUrl: f.mobileImageUrl, linkUrl: f.linkUrl || null, ctaLabel: f.ctaLabel || null, placement: f.placement, isActive: f.isActive },
    }),
    success: f.id ? 'Banner updated' : 'Banner created',
    onSuccess: () => dlg.close(),
  });
  const toggle = useAdminMutation<AdminBannerView>({ request: (b) => ({ path: `/admin/banners/${b.id}`, method: 'PATCH', body: { isActive: !b.isActive } }), success: 'Banner updated' });
  const remove = useAdminMutation<string>({ request: (id) => ({ path: `/admin/banners/${id}`, method: 'DELETE' }), success: 'Banner deleted', onSuccess: () => del.close() });
  const columns: Column<AdminBannerView>[] = [
    { key: 'b', header: 'Banner', primary: true, cell: (b) => <div className="flex items-center gap-3"><Thumb src={b.imageUrl} alt="" className="h-12 w-24" /><TitleCell title={b.title} subtitle={b.subtitle ?? ''} /></div> },
    { key: 'placement', header: 'Placement', cell: (b) => humanize(b.placement) },
    { key: 'link', header: 'Link', hideOnMobile: true, cell: (b) => <span className="text-gray-600">{b.linkUrl ?? '—'}</span> },
    { key: 'status', header: 'Status', cell: (b) => <StatusBadge status={b.live ? 'ACTIVE' : 'INACTIVE'} label={b.live ? 'Live' : b.isActive ? 'Scheduled' : 'Hidden'} /> },
  ];
  return (
    <div>
      <PageHeader
        title="Banners"
        description="Homepage hero slides and promo strips."
        actions={
          <Button variant="secondary" onClick={() => { setF({ title: '', subtitle: '', imageUrl: null, mobileImageUrl: null, linkUrl: '', ctaLabel: '', placement: 'HOME_HERO', isActive: true }); dlg.open(true); }}>
            <Plus className="size-4" /> New banner
          </Button>
        }
      />
      <DataTable
        caption="Banners"
        rows={q.data}
        columns={columns}
        rowKey={(b) => b.id}
        loading={q.isLoading}
        error={q.error}
        onRetry={() => q.refetch()}
        empty={{ title: 'No banners yet' }}
        rowActions={(b) => [
          { label: 'Edit', icon: <Pencil />, onSelect: () => { setF({ id: b.id, title: b.title, subtitle: b.subtitle ?? '', imageUrl: b.imageUrl, mobileImageUrl: b.mobileImageUrl, linkUrl: b.linkUrl ?? '', ctaLabel: b.ctaLabel ?? '', placement: b.placement, isActive: b.isActive }); dlg.open(true); } },
          { label: b.isActive ? 'Hide' : 'Show', icon: b.isActive ? <EyeOff /> : <Eye />, onSelect: () => toggle.mutate(b) },
          { label: 'Delete', icon: <Trash2 />, danger: true, onSelect: () => del.open(b) },
        ]}
      />
      <FormDialog open={dlg.isOpen} onOpenChange={(v) => !v && dlg.close()} title={f.id ? 'Edit banner' : 'New banner'} loading={save.isPending} onSubmit={() => save.mutate()} size="lg">
        <Field label="Headline" htmlFor="bn-title" required>
          <Input id="bn-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        </Field>
        <Field label="Subtitle" htmlFor="bn-sub">
          <Input id="bn-sub" value={f.subtitle} onChange={(e) => setF({ ...f, subtitle: e.target.value })} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <SingleImageUpload value={f.imageUrl} onChange={(url) => setF({ ...f, imageUrl: url })} purpose="banner" label="Desktop image (1600×640)" aspect="aspect-[5/2]" />
          <SingleImageUpload value={f.mobileImageUrl} onChange={(url) => setF({ ...f, mobileImageUrl: url })} purpose="banner" label="Mobile image (square)" />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Link" htmlFor="bn-link">
            <Input id="bn-link" value={f.linkUrl} onChange={(e) => setF({ ...f, linkUrl: e.target.value })} placeholder="/c/mobiles" />
          </Field>
          <Field label="Button text" htmlFor="bn-cta">
            <Input id="bn-cta" value={f.ctaLabel} onChange={(e) => setF({ ...f, ctaLabel: e.target.value })} />
          </Field>
          <Field label="Placement" htmlFor="bn-place">
            <Select id="bn-place" value={f.placement} onChange={(e) => setF({ ...f, placement: e.target.value })}>
              <option value="HOME_HERO">Home hero</option>
              <option value="HOME_STRIP">Home promo strip</option>
              <option value="CATEGORY_TOP">Category top</option>
            </Select>
          </Field>
        </div>
      </FormDialog>
      <ConfirmDialog open={del.isOpen} onOpenChange={(v) => !v && del.close()} title="Delete banner?" confirmLabel="Delete" loading={remove.isPending} onConfirm={() => del.target && remove.mutate(del.target.id)} />
    </div>
  );
}

// ── Homepage sections ────────────────────────────────────────────────────────
export function HomepageView() {
  const q = useAdminQuery<AdminHomeSectionView[]>('/admin/home-sections');
  const rows = q.data ?? [];
  const toggle = useAdminMutation<AdminHomeSectionView>({ request: (s) => ({ path: `/admin/home-sections/${s.id}`, method: 'PATCH', body: { isActive: !s.isActive } }), success: 'Section updated' });
  const reorder = useAdminMutation<string[]>({ request: (ids) => ({ path: '/admin/home-sections/reorder', body: { ids } }), success: 'Homepage order saved' });
  const move = (idx: number, dir: -1 | 1) => {
    const ids = rows.map((r) => r.id);
    const j = idx + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[idx], ids[j]] = [ids[j]!, ids[idx]!];
    reorder.mutate(ids);
  };
  return (
    <div>
      <PageHeader title="Homepage" description="Sections of the storefront homepage, top to bottom. Changes go live within a minute." actions={<Button variant="outline" onClick={() => window.open('/', '_blank')}>Preview storefront</Button>} />
      <Panel>
        {q.isLoading ? (
          <p className="text-sm text-gray-500">Loading…</p>
        ) : (
          <ol className="divide-y divide-gray-100">
            {rows.map((s, idx) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex items-center gap-3">
                  <span className="flex size-8 items-center justify-center rounded-lg bg-brand-50 text-sm font-bold text-brand-700">{idx + 1}</span>
                  <TitleCell title={s.title} subtitle={`${humanize(s.type)}${s.subtitle ? ` · ${s.subtitle}` : ''}`} />
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={s.live ? 'ACTIVE' : 'INACTIVE'} label={s.live ? 'Live' : 'Hidden'} />
                  <Button size="icon" variant="ghost" aria-label="Move up" disabled={idx === 0 || reorder.isPending} onClick={() => move(idx, -1)}>
                    <ArrowUp className="size-4" />
                  </Button>
                  <Button size="icon" variant="ghost" aria-label="Move down" disabled={idx === rows.length - 1 || reorder.isPending} onClick={() => move(idx, 1)}>
                    <ArrowDown className="size-4" />
                  </Button>
                  <Switch checked={s.isActive} onCheckedChange={() => toggle.mutate(s)} label={`Show ${s.title}`} />
                </div>
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </div>
  );
}

// ── Reviews ──────────────────────────────────────────────────────────────────
export function ReviewsView() {
  const list = usePaged<AdminReviewView>('/admin/reviews', ['status'], 20);
  const reject = useConfirm<AdminReviewView>();
  const approve = useAdminMutation<string>({ request: (id) => ({ path: `/admin/reviews/${id}/approve` }), success: 'Review published' });
  const rejectM = useAdminMutation<{ id: string; reason: string }>({ request: (v) => ({ path: `/admin/reviews/${v.id}/reject`, body: { reason: v.reason } }), success: 'Review rejected', onSuccess: () => reject.close() });
  const columns: Column<AdminReviewView>[] = [
    { key: 'review', header: 'Review', primary: true, cell: (r) => <div className="max-w-md"><Stars value={r.rating} size={14} /><div className="mt-1 font-semibold">{r.title ?? 'No title'}</div><p className="line-clamp-2 text-xs text-gray-600">{r.body}</p></div> },
    { key: 'product', header: 'Product', cell: (r) => <TitleCell title={r.product.title} subtitle={r.product.storeName} /> },
    { key: 'user', header: 'Customer', hideOnMobile: true, cell: (r) => `${r.user.name}${r.verifiedPurchase ? ' · Verified' : ''}` },
    { key: 'date', header: 'Date', hideOnMobile: true, cell: (r) => formatDate(r.createdAt) },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
  ];
  return (
    <div>
      <PageHeader title="Reviews" description="Only verified buyers can review. Approved reviews update product and seller ratings." />
      <FilterBar keys={['status']}>
        <TabFilter param="status" options={[{ value: '', label: 'All' }, { value: 'PENDING', label: 'Pending' }, { value: 'APPROVED', label: 'Approved' }, { value: 'REJECTED', label: 'Rejected' }]} />
      </FilterBar>
      <DataTable caption="Reviews" rows={list.data?.items} columns={columns} rowKey={(r) => r.id} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} page={list.page} totalPages={list.data?.totalPages} onPage={list.onPage} empty={{ title: 'No reviews to show' }}
        rowActions={(r) => [
          { label: 'Approve', icon: <Check />, onSelect: () => approve.mutate(r.id), hidden: r.status === 'APPROVED' },
          { label: 'Reject', icon: <X />, danger: true, onSelect: () => reject.open(r), hidden: r.status === 'REJECTED' },
        ]}
      />
      <ConfirmDialog open={reject.isOpen} onOpenChange={(v) => !v && reject.close()} title="Reject review?" confirmLabel="Reject" reason={{ label: 'Reason (shared with the author)' }} loading={rejectM.isPending} onConfirm={(reason) => reject.target && rejectM.mutate({ id: reject.target.id, reason })} />
    </div>
  );
}

// ── Newsletter ───────────────────────────────────────────────────────────────
export function NewsletterView() {
  const list = usePaged<NewsletterSubscriberView>('/admin/newsletter', ['q', 'status'], 50);
  const columns: Column<NewsletterSubscriberView>[] = [
    { key: 'email', header: 'Email', primary: true, cell: (s) => s.email },
    { key: 'source', header: 'Source', hideOnMobile: true, cell: (s) => s.source ?? '—' },
    { key: 'since', header: 'Subscribed', cell: (s) => formatDate(s.subscribedAt) },
    { key: 'status', header: 'Status', cell: (s) => <StatusBadge status={s.subscribed ? 'ACTIVE' : 'INACTIVE'} label={s.subscribed ? 'Subscribed' : 'Unsubscribed'} /> },
  ];
  return (
    <div>
      <PageHeader title="Newsletter" description="People who subscribed from the storefront footer." actions={<Button variant="outline" onClick={() => downloadFromApi('/admin/newsletter/export.csv', 'rshub-newsletter.csv')}><Download className="size-4" /> Export CSV</Button>} />
      <FilterBar keys={['q', 'status']}>
        <SearchFilter placeholder="Search email…" />
      </FilterBar>
      <DataTable caption="Subscribers" rows={list.data?.items} columns={columns} rowKey={(s) => s.id} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} page={list.page} totalPages={list.data?.totalPages} total={list.data?.total} onPage={list.onPage} empty={{ title: 'No subscribers yet' }} />
    </div>
  );
}

// ── AI admin assistant ───────────────────────────────────────────────────────
const SUGGESTIONS = ["What are today's sales?", 'Which products are low in stock?', 'Which sellers have the highest sales?', 'What are our best-selling products?', 'Summarize customer complaints'];

export function AiAssistantView() {
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; text: string }[]>([]);
  const [input, setInput] = useState('');
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const actions = useAdminQuery<AiPendingActionView[] | { items: AiPendingActionView[] }>('/ai/admin/actions', { status: 'PENDING' });
  const pending = Array.isArray(actions.data) ? actions.data : (actions.data?.items ?? []);
  const decide = useAdminMutation<{ id: string; ok: boolean }>({ request: (v) => ({ path: `/ai/admin/actions/${v.id}/${v.ok ? 'confirm' : 'reject'}` }), success: (_r, v) => (v.ok ? 'Action confirmed and executed' : 'Action rejected') });
  const send = async (text: string) => {
    if (!text.trim() || busy) return;
    setMessages((m) => [...m, { role: 'user', text }]);
    setInput('');
    setBusy(true);
    try {
      const r = await api<AiChatResponse>('/ai/admin/chat', { method: 'POST', body: { message: text, conversationId } });
      setConversationId(r.conversationId);
      setMessages((m) => [...m, { role: 'assistant', text: r.reply }]);
      if (r.pendingActions?.length) void actions.refetch();
    } catch (e) {
      setMessages((m) => [...m, { role: 'assistant', text: `⚠️ ${errorMessage(e)}` }]);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <PageHeader title="AI Assistant" description="Ask about sales, stock, sellers and complaints using live RSHUB data. Sensitive actions are only proposed — you confirm them below." />
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel className="lg:col-span-2" title="Chat">
          <div className="flex h-[480px] flex-col">
            <div className="flex-1 space-y-3 overflow-y-auto pr-1" aria-live="polite">
              {messages.length === 0 && (
                <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
                  <Sparkles className="size-8 text-brand-600" />
                  <p className="text-sm text-gray-500">Try one of these:</p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {SUGGESTIONS.map((s) => (
                      <button key={s} type="button" onClick={() => send(s)} className="rounded-full border border-brand-100 bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100">
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {messages.map((m, i) => (
                <div key={i} className={m.role === 'user' ? 'ml-auto max-w-[80%] rounded-2xl rounded-br-sm bg-brand-600 px-4 py-2.5 text-sm text-white' : 'max-w-[85%] rounded-2xl rounded-bl-sm bg-gray-100 px-4 py-2.5 text-sm whitespace-pre-wrap text-navy-900'}>
                  {m.text}
                </div>
              ))}
              {busy && <div className="max-w-[60%] rounded-2xl bg-gray-100 px-4 py-2.5 text-sm text-gray-500">Thinking…</div>}
            </div>
            <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void send(input); }}>
              <Input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask anything about the marketplace…" aria-label="Message" />
              <Button type="submit" variant="secondary" loading={busy} aria-label="Send">
                <Send className="size-4" />
              </Button>
            </form>
          </div>
        </Panel>
        <Panel title="Pending actions" description="Proposed by the assistant. Nothing runs until you confirm.">
          {pending.length === 0 ? (
            <p className="text-sm text-gray-500">No actions waiting for confirmation.</p>
          ) : (
            <ul className="space-y-3">
              {pending.map((a) => (
                <li key={a.id} className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 text-sm">
                  <div className="font-semibold">{humanize(a.actionType)}</div>
                  <p className="mt-1 text-gray-700">{a.summary}</p>
                  <p className="mt-1 text-xs text-gray-500">Expires {formatDateTime(a.expiresAt)}</p>
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => decide.mutate({ id: a.id, ok: true })}>
                      <Check className="size-4" /> Confirm
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => decide.mutate({ id: a.id, ok: false })}>
                      <X className="size-4" /> Reject
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

export { Textarea };
