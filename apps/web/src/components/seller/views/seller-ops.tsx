'use client';

import { formatINR, RETURN_REASON_LABELS, STATUS_LABELS, type OrderStatus, type ReturnReason } from '@rshub/shared';
import { AlertTriangle, Ban, Check, Download, PackageCheck, PackageOpen, Pencil, Printer, Truck, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/empty-state';
import { Field, Input, Select } from '@/components/ui/input';
import { formatDateTime } from '@/lib/utils';
import { useAdminMutation, useAdminQuery } from '@/components/admin/hooks/use-admin';
import { ConfirmDialog, useConfirm } from '@/components/admin/kit/confirm-dialog';
import { DataTable, type Column } from '@/components/admin/kit/data-table';
import { FilterBar, SearchFilter, TabFilter } from '@/components/admin/kit/filter-bar';
import { PageHeader } from '@/components/admin/kit/page-header';
import { PageSkeleton } from '@/components/admin/kit/page-skeleton';
import { DetailList, Panel } from '@/components/admin/kit/panel';
import { StatusBadge } from '@/components/admin/kit/status-badge';
import { downloadFromApi, openFromApi } from '@/components/admin/lib/download';
import { FormDialog, money, TitleCell, useDialog, usePaged } from '@/components/admin/views/common';
import { parseRupeesToPaise, paiseToRupeeInput } from '../lib/money';
import type { InventoryItemView } from '../lib/types';
import type { SellerOrderCounts, SellerOrderDetail, SellerOrderSummary, SellerReturn } from '../lib/types';

// ── Orders ───────────────────────────────────────────────────────────────────
export function SellerOrdersView() {
  const counts = useAdminQuery<SellerOrderCounts>('/seller/orders/counts');
  const list = usePaged<SellerOrderSummary>('/seller/orders', ['status', 'q', 'slaBreached'], 20);
  const c = counts.data?.counts ?? {};
  const tab = (value: OrderStatus | '', label: string) => ({ value, label, count: value ? c[value] : counts.data?.total });
  const columns: Column<SellerOrderSummary>[] = [
    {
      key: 'order',
      header: 'Order',
      primary: true,
      cell: (o) => (
        <div>
          <div className="flex items-center gap-1.5 font-semibold text-brand-700">
            {o.orderNumber}
            {o.slaBreached && <AlertTriangle className="size-4 text-amber-500" aria-label="Accept overdue (SLA 24h)" />}
          </div>
          <div className="text-xs text-gray-500">{formatDateTime(o.placedAt)}</div>
        </div>
      ),
    },
    { key: 'items', header: 'Items', cell: (o) => <TitleCell image={o.items[0]?.imageUrl ?? null} title={o.items[0]?.title ?? ''} subtitle={o.items.length > 1 ? `+${o.items.length - 1} more · ${o.totals.itemCount} units` : `Qty ${o.items[0]?.quantity ?? 0}`} /> },
    { key: 'buyer', header: 'Ship to', hideOnMobile: true, cell: (o) => `${o.buyer.name} · ${o.buyer.city}, ${o.buyer.state}` },
    { key: 'amount', header: 'Amount', align: 'right', cell: (o) => <span className="font-semibold">{formatINR(o.totals.netPaise)}</span> },
    { key: 'pay', header: 'Payment', hideOnMobile: true, cell: (o) => (o.paymentMethod === 'COD' ? 'COD' : 'Prepaid') },
    { key: 'status', header: 'Status', cell: (o) => <StatusBadge status={o.status} /> },
  ];
  return (
    <div>
      <PageHeader title="Orders" description="Accept within 24 hours, pack, then ship. Orders marked ⚠ are past the acceptance SLA." />
      <FilterBar keys={['status', 'q', 'slaBreached']}>
        <TabFilter param="status" options={[tab('', 'All'), tab('CONFIRMED', 'New'), tab('PROCESSING', 'Accepted'), tab('PACKED', 'Packed'), tab('SHIPPED', 'Shipped'), tab('DELIVERED', 'Delivered'), tab('CANCELLED', 'Cancelled')]} />
        <SearchFilter placeholder="Order number…" />
      </FilterBar>
      <DataTable
        caption="Orders"
        rows={list.data?.items}
        columns={columns}
        rowKey={(o) => o.shipmentId}
        rowHref={(o) => `/seller/orders/${o.shipmentId}`}
        loading={list.isLoading}
        error={list.error}
        onRetry={() => list.refetch()}
        page={list.page}
        totalPages={list.data?.totalPages}
        total={list.data?.total}
        onPage={list.onPage}
        empty={{ title: 'No orders here yet', description: 'New orders appear the moment a customer places them.' }}
      />
    </div>
  );
}

export function SellerOrderDetailView({ id }: { id: string }) {
  const q = useAdminQuery<SellerOrderDetail>(`/seller/orders/${id}`);
  const pack = useDialog<true>();
  const ship = useDialog<true>();
  const cancel = useConfirm<true>();
  const [weight, setWeight] = useState('500');
  const [courier, setCourier] = useState({ courierName: '', awbCode: '', trackingUrl: '' });
  const act = useAdminMutation<{ action: string; body?: unknown }>({
    request: (v) => ({ path: `/seller/orders/${id}/${v.action}`, body: v.body ?? {} }),
    success: (_r, v) => ({ accept: 'Order accepted', pack: 'Packed — GST invoice generated', ship: 'Shipped — customer notified', status: 'Status updated', cancel: 'Order cancelled' })[v.action] ?? 'Updated',
    onSuccess: () => { pack.close(); ship.close(); cancel.close(); },
  });
  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <ErrorState title="Couldn’t load this order" description={q.error?.message} onRetry={() => q.refetch()} />;
  const o = q.data;
  const can = (a: string) => o.allowedActions.includes(a as never);
  const a = o.shippingAddress;
  return (
    <div>
      <PageHeader
        back={{ href: '/seller/orders', label: 'Orders' }}
        title={`Order ${o.orderNumber}`}
        description={`Placed ${formatDateTime(o.placedAt)} · ${o.paymentMethod === 'COD' ? `Cash on Delivery — collect ${formatINR(o.codAmountPaise)}` : 'Prepaid'}`}
        meta={<StatusBadge status={o.status} />}
        actions={
          <div className="flex flex-wrap gap-2">
            {can('accept') && <Button variant="secondary" loading={act.isPending} onClick={() => act.mutate({ action: 'accept' })}><Check className="size-4" /> Accept order</Button>}
            {can('pack') && <Button variant="secondary" onClick={() => pack.open(true)}><PackageOpen className="size-4" /> Mark packed</Button>}
            {can('ship') && <Button variant="primary" onClick={() => { setCourier({ courierName: '', awbCode: '', trackingUrl: '' }); ship.open(true); }}><Truck className="size-4" /> Ship</Button>}
            {can('mark_out_for_delivery') && <Button variant="subtle" onClick={() => act.mutate({ action: 'status', body: { to: 'OUT_FOR_DELIVERY' } })}>Out for delivery</Button>}
            {can('mark_delivered') && <Button variant="subtle" onClick={() => act.mutate({ action: 'status', body: { to: 'DELIVERED' } })}><PackageCheck className="size-4" /> Mark delivered</Button>}
            {o.invoice && <Button variant="outline" onClick={() => downloadFromApi(`/seller/orders/${id}/invoice`, `${o.invoice!.invoiceNumber}.pdf`)}><Download className="size-4" /> Invoice</Button>}
            {can('label') && <Button variant="outline" onClick={() => openFromApi(`/seller/orders/${id}/label`)}><Printer className="size-4" /> Label</Button>}
            {can('cancel') && <Button variant="ghost" onClick={() => cancel.open(true)}><Ban className="size-4" /> Cancel</Button>}
          </div>
        }
      />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Panel title="Items">
            <ul className="divide-y divide-gray-100">
              {o.items.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 py-3">
                  <TitleCell image={i.imageUrl} title={i.title} subtitle={`${i.variantTitle ? `${i.variantTitle} · ` : ''}SKU ${i.sku} · Qty ${i.quantity} · HSN ${i.hsnCode} · GST ${i.gstRateBps / 100}%`} />
                  <div className="text-right">
                    <div className="font-semibold">{formatINR(i.netPaise)}</div>
                    <StatusBadge status={i.status} />
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
          {o.events.length > 0 && (
            <Panel title="Tracking timeline">
              <ol className="space-y-2 border-l-2 border-brand-100 pl-4">
                {o.events.map((e, idx) => (
                  <li key={idx} className="text-sm">
                    <span className="font-semibold">{e.description}</span>
                    <span className="ml-2 text-xs text-gray-500">{formatDateTime(e.occurredAt)}{e.location ? ` · ${e.location}` : ''}</span>
                  </li>
                ))}
              </ol>
            </Panel>
          )}
        </div>
        <div className="space-y-5">
          <Panel title="Ship to">
            <p className="text-sm leading-6 text-gray-700">
              <span className="font-semibold text-navy-900">{a.name}</span><br />
              {a.line1}{a.line2 ? `, ${a.line2}` : ''}{a.landmark ? `, near ${a.landmark}` : ''}<br />
              {a.city}, {a.state} {a.pincode}<br />
              {a.phone}
            </p>
          </Panel>
          <Panel title="Shipment">
            <DetailList
              items={[
                { label: 'Shipping', value: o.provider === 'SHIPROCKET' ? 'Shiprocket (automatic AWB)' : 'Self-ship (enter courier & AWB)' },
                { label: 'Courier', value: o.courierName ?? '—' },
                { label: 'AWB', value: o.awbCode ?? '—' },
                { label: 'Weight', value: o.weightGrams ? `${o.weightGrams} g` : '—' },
                { label: 'Invoice', value: o.invoice?.invoiceNumber ?? 'Generated when packed' },
                { label: 'Your earnings (before fees)', value: money(o.totals.netPaise) },
              ]}
            />
          </Panel>
        </div>
      </div>
      <FormDialog open={pack.isOpen} onOpenChange={(v) => !v && pack.close()} title="Mark as packed" description="A GST tax invoice is generated automatically." submitLabel="Mark packed" loading={act.isPending} onSubmit={() => act.mutate({ action: 'pack', body: { weightGrams: Number(weight) } })}>
        <Field label="Package weight (grams)" htmlFor="pk-w" required>
          <Input id="pk-w" type="number" min={1} value={weight} onChange={(e) => setWeight(e.target.value)} />
        </Field>
      </FormDialog>
      <FormDialog open={ship.isOpen} onOpenChange={(v) => !v && ship.close()} title="Ship this order" description={o.provider === 'SHIPROCKET' ? 'Shiprocket assigns a courier and AWB automatically.' : 'Enter the courier and AWB from your shipping receipt.'} submitLabel="Mark shipped" loading={act.isPending} onSubmit={() => act.mutate({ action: 'ship', body: o.provider === 'SHIPROCKET' ? {} : { courierName: courier.courierName, awbCode: courier.awbCode, trackingUrl: courier.trackingUrl || undefined } })}>
        {o.provider !== 'SHIPROCKET' && (
          <>
            <Field label="Courier" htmlFor="sp-c" required>
              <Select id="sp-c" value={courier.courierName} onChange={(e) => setCourier({ ...courier, courierName: e.target.value })}>
                <option value="">Select courier</option>
                {['Delhivery', 'Blue Dart', 'Ekart', 'DTDC', 'XpressBees', 'Shadowfax', 'India Post'].map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </Field>
            <Field label="AWB / tracking number" htmlFor="sp-awb" required>
              <Input id="sp-awb" value={courier.awbCode} onChange={(e) => setCourier({ ...courier, awbCode: e.target.value.toUpperCase() })} />
            </Field>
            <Field label="Tracking URL (optional)" htmlFor="sp-url">
              <Input id="sp-url" value={courier.trackingUrl} onChange={(e) => setCourier({ ...courier, trackingUrl: e.target.value })} placeholder="https://" />
            </Field>
          </>
        )}
      </FormDialog>
      <ConfirmDialog open={cancel.isOpen} onOpenChange={(v) => !v && cancel.close()} title="Cancel this order?" description="Stock is released and prepaid customers are refunded automatically. Frequent cancellations affect your seller rating." confirmLabel="Cancel order" reason={{ label: 'Reason (shown to the customer)' }} loading={act.isPending} onConfirm={(reason) => act.mutate({ action: 'cancel', body: { reason } })} />
    </div>
  );
}

// ── Returns ──────────────────────────────────────────────────────────────────
export function SellerReturnsView() {
  const list = usePaged<SellerReturn>('/seller/returns', ['status'], 20);
  const reject = useConfirm<SellerReturn>();
  const act = useAdminMutation<{ id: string; action: 'approve' | 'picked-up' | 'receive' }>({
    request: (v) => ({ path: `/seller/returns/${v.id}/${v.action}`, body: {} }),
    success: (_r, v) => (v.action === 'approve' ? 'Return approved — pickup can be scheduled' : v.action === 'receive' ? 'Received — refund started for the customer' : 'Marked as picked up'),
  });
  const rejectM = useAdminMutation<{ id: string; reason: string }>({ request: (v) => ({ path: `/seller/returns/${v.id}/reject`, body: { reason: v.reason } }), success: 'Return rejected', onSuccess: () => reject.close() });
  const columns: Column<SellerReturn>[] = [
    { key: 'item', header: 'Item', primary: true, cell: (r) => <TitleCell image={r.imageUrl} title={r.productTitle} subtitle={`Order ${r.orderNumber} · ${r.sku} · Qty ${r.quantity}`} /> },
    { key: 'reason', header: 'Reason', cell: (r) => <div><div>{RETURN_REASON_LABELS[r.reason as ReturnReason] ?? r.reason}</div>{r.comment && <div className="line-clamp-1 text-xs text-gray-500">“{r.comment}”</div>}</div> },
    { key: 'customer', header: 'Customer', hideOnMobile: true, cell: (r) => r.customer.name },
    { key: 'refund', header: 'Refund', align: 'right', cell: (r) => money(r.refundAmountPaise) },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
  ];
  return (
    <div>
      <PageHeader title="Returns" description="Review return requests within 48 hours. Refunds start automatically when you mark the item received." />
      <FilterBar keys={['status']}>
        <TabFilter param="status" options={[{ value: '', label: 'All' }, { value: 'REQUESTED', label: 'New' }, { value: 'APPROVED', label: 'Approved' }, { value: 'PICKED_UP', label: 'Picked up' }, { value: 'RECEIVED', label: 'Received' }, { value: 'REFUNDED', label: 'Refunded' }, { value: 'REJECTED', label: 'Rejected' }]} />
      </FilterBar>
      <DataTable caption="Returns" rows={list.data?.items} columns={columns} rowKey={(r) => r.id} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} page={list.page} totalPages={list.data?.totalPages} onPage={list.onPage} empty={{ title: 'No return requests', description: 'Great — customers are happy with their orders.' }}
        rowActions={(r) => [
          { label: 'Approve', icon: <Check />, onSelect: () => act.mutate({ id: r.id, action: 'approve' }), hidden: r.status !== 'REQUESTED' },
          { label: 'Reject', icon: <X />, danger: true, onSelect: () => reject.open(r), hidden: r.status !== 'REQUESTED' },
          { label: 'Mark picked up', icon: <Truck />, onSelect: () => act.mutate({ id: r.id, action: 'picked-up' }), hidden: r.status !== 'APPROVED' },
          { label: 'Mark received', icon: <PackageCheck />, onSelect: () => act.mutate({ id: r.id, action: 'receive' }), hidden: !['APPROVED', 'PICKED_UP'].includes(r.status) },
        ]}
      />
      <ConfirmDialog open={reject.isOpen} onOpenChange={(v) => !v && reject.close()} title="Reject return?" description="Explain clearly — customers can escalate to RSHUB support." confirmLabel="Reject" reason={{ label: 'Reason' }} loading={rejectM.isPending} onConfirm={(reason) => reject.target && rejectM.mutate({ id: reject.target.id, reason })} />
    </div>
  );
}

// ── Inventory ────────────────────────────────────────────────────────────────
export function SellerInventoryView() {
  const list = usePaged<InventoryItemView>('/seller/inventory', ['q', 'lowStockOnly'], 30);
  const stockDlg = useDialog<InventoryItemView>();
  const priceDlg = useDialog<InventoryItemView>();
  const [mode, setMode] = useState<'set' | 'delta'>('delta');
  const [value, setValue] = useState('');
  const [price, setPrice] = useState({ price: '', mrp: '' });
  const stock = useAdminMutation<{ variantId: string }>({ request: (v) => ({ path: `/seller/variants/${v.variantId}/stock`, method: 'PATCH', body: { mode, value: Number(value) } }), success: 'Stock updated', onSuccess: () => stockDlg.close() });
  const priceM = useAdminMutation<{ variantId: string }>({
    request: (v) => ({ path: `/seller/variants/${v.variantId}/price`, method: 'PATCH', body: { pricePaise: parseRupeesToPaise(price.price), mrpPaise: parseRupeesToPaise(price.mrp) } }),
    success: 'Price updated',
    onSuccess: () => priceDlg.close(),
  });
  const columns: Column<InventoryItemView>[] = [
    { key: 'p', header: 'Variant', primary: true, cell: (i) => <TitleCell image={i.product.imageUrl} title={i.product.title} subtitle={`${i.sku}${i.variantTitle ? ` · ${i.variantTitle}` : ''}`} /> },
    { key: 'price', header: 'Price / MRP', align: 'right', cell: (i) => `${money(i.pricePaise)} / ${money(i.mrpPaise)}` },
    { key: 'stock', header: 'Stock', align: 'right', sortValue: (i) => i.stock, cell: (i) => <span className={i.stock === 0 ? 'font-bold text-danger-500' : i.isLowStock ? 'font-semibold text-amber-600' : 'font-semibold'}>{i.stock === 0 ? 'Out of stock' : i.stock}</span> },
    { key: 'status', header: 'Listing', hideOnMobile: true, cell: (i) => <StatusBadge status={i.product.status} /> },
  ];
  return (
    <div>
      <PageHeader title="Inventory" description="Low-stock variants first. Price and stock changes never send a product back to review." />
      <FilterBar keys={['q']}>
        <SearchFilter placeholder="SKU or product…" />
      </FilterBar>
      <DataTable caption="Inventory" rows={list.data?.items} columns={columns} rowKey={(i) => i.variantId} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} page={list.page} totalPages={list.data?.totalPages} total={list.data?.total} onPage={list.onPage} empty={{ title: 'No variants yet', description: 'Add a product to start selling.' }}
        rowActions={(i) => [
          { label: 'Update stock', icon: <Pencil />, onSelect: () => { setMode('delta'); setValue(''); stockDlg.open(i); } },
          { label: 'Change price', icon: <Pencil />, onSelect: () => { setPrice({ price: paiseToRupeeInput(i.pricePaise), mrp: paiseToRupeeInput(i.mrpPaise) }); priceDlg.open(i); } },
        ]}
      />
      {stockDlg.value && (
        <FormDialog open={stockDlg.isOpen} onOpenChange={(v) => !v && stockDlg.close()} title="Update stock" description={`${stockDlg.value.product.title} · now ${stockDlg.value.stock} in stock`} loading={stock.isPending} onSubmit={() => stock.mutate({ variantId: stockDlg.value!.variantId })}>
          <Field label="Change" htmlFor="st-mode">
            <Select id="st-mode" value={mode} onChange={(e) => setMode(e.target.value as 'set' | 'delta')}>
              <option value="delta">Add received units (use − to remove)</option>
              <option value="set">Set exact stock</option>
            </Select>
          </Field>
          <Field label={mode === 'delta' ? 'Units' : 'New stock'} htmlFor="st-val" required>
            <Input id="st-val" type="number" value={value} onChange={(e) => setValue(e.target.value)} />
          </Field>
        </FormDialog>
      )}
      {priceDlg.value && (
        <FormDialog open={priceDlg.isOpen} onOpenChange={(v) => !v && priceDlg.close()} title="Change price" description={priceDlg.value.product.title} loading={priceM.isPending} onSubmit={() => priceM.mutate({ variantId: priceDlg.value!.variantId })}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Selling price (₹, incl. GST)" htmlFor="pr-p" required>
              <Input id="pr-p" inputMode="decimal" value={price.price} onChange={(e) => setPrice({ ...price, price: e.target.value })} />
            </Field>
            <Field label="MRP (₹)" htmlFor="pr-m" required>
              <Input id="pr-m" inputMode="decimal" value={price.mrp} onChange={(e) => setPrice({ ...price, mrp: e.target.value })} />
            </Field>
          </div>
        </FormDialog>
      )}
    </div>
  );
}

export { STATUS_LABELS };
