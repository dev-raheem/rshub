'use client';

import { formatINR, ORDER_STATUSES, RETURN_REASON_LABELS, STATUS_LABELS, type OrderStatus, type ReturnReason } from '@rshub/shared';
import { Ban, Check, Download, Eye, PackageCheck, Pencil, Plus, RefreshCw, Truck, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { ErrorState } from '@/components/ui/empty-state';
import { formatDate, formatDateTime } from '@/lib/utils';
import { useAdminMutation, useAdminQuery, useCan } from '../hooks/use-admin';
import { ConfirmDialog, useConfirm } from '../kit/confirm-dialog';
import { DataTable, type Column } from '../kit/data-table';
import { DateRangeFilter, FilterBar, SearchFilter, SelectFilter, TabFilter } from '../kit/filter-bar';
import { PageHeader } from '../kit/page-header';
import { PageSkeleton } from '../kit/page-skeleton';
import { DetailList, Panel } from '../kit/panel';
import { StatusBadge } from '../kit/status-badge';
import { downloadFromApi } from '../lib/download';
import { rupeesInputToPaise } from '../lib/format';
import type { AdminInvoiceRow, AdminOrderDetail, AdminOrderRow, AdminRefundView, AdminReturnView, CouponView } from '../lib/types';
import { FormDialog, money, TitleCell, useDialog, usePaged } from './common';

const STATUS_OPTIONS = ORDER_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }));

// ── Orders list ──────────────────────────────────────────────────────────────
export function OrdersView() {
  const list = usePaged<AdminOrderRow>('/admin/orders', ['status', 'paymentMethod', 'paymentStatus', 'q', 'from', 'to'], 20);
  const columns: Column<AdminOrderRow>[] = [
    {
      key: 'order',
      header: 'Order',
      primary: true,
      sortValue: (o) => o.placedAt,
      cell: (o) => (
        <div>
          <div className="font-semibold text-brand-700">{o.orderNumber}</div>
          <div className="text-xs text-gray-500">{formatDateTime(o.placedAt)}</div>
        </div>
      ),
    },
    { key: 'customer', header: 'Customer', cell: (o) => <TitleCell title={o.customer.name} subtitle={o.customer.email ?? o.customer.phone ?? ''} /> },
    { key: 'items', header: 'Items', align: 'right', hideOnMobile: true, cell: (o) => `${o.itemCount} · ${o.sellerCount} seller${o.sellerCount > 1 ? 's' : ''}` },
    { key: 'total', header: 'Total', align: 'right', sortValue: (o) => o.totalPaise, cell: (o) => <span className="font-semibold">{formatINR(o.totalPaise)}</span> },
    {
      key: 'payment',
      header: 'Payment',
      hideOnMobile: true,
      cell: (o) => (
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-gray-600">{o.paymentMethod === 'COD' ? 'Cash on Delivery' : 'Razorpay'}</span>
          <StatusBadge status={o.paymentStatus} />
        </div>
      ),
    },
    { key: 'status', header: 'Status', cell: (o) => <StatusBadge status={o.status} /> },
  ];
  return (
    <div>
      <PageHeader title="Orders" description="All marketplace orders. Open an order to manage shipments, cancellations and refunds." />
      <FilterBar keys={['status', 'paymentMethod', 'paymentStatus', 'q', 'from', 'to']}>
        <SearchFilter placeholder="Order number, email or phone…" />
        <SelectFilter param="status" label="Status" options={STATUS_OPTIONS} allLabel="All statuses" />
        <SelectFilter param="paymentMethod" label="Payment" options={[{ value: 'RAZORPAY', label: 'Razorpay' }, { value: 'COD', label: 'Cash on Delivery' }]} allLabel="All methods" />
        <DateRangeFilter />
      </FilterBar>
      <DataTable
        caption="Orders"
        rows={list.data?.items}
        columns={columns}
        rowKey={(o) => o.id}
        rowHref={(o) => `/admin/orders/${o.id}`}
        loading={list.isLoading}
        error={list.error}
        onRetry={() => list.refetch()}
        page={list.page}
        totalPages={list.data?.totalPages}
        total={list.data?.total}
        onPage={list.onPage}
        empty={{ title: 'No orders match these filters' }}
      />
    </div>
  );
}

// ── Order detail ─────────────────────────────────────────────────────────────
const NEXT_ADMIN_STATUS: Partial<Record<OrderStatus, ('PROCESSING' | 'PACKED' | 'SHIPPED' | 'OUT_FOR_DELIVERY' | 'DELIVERED')[]>> = {
  CONFIRMED: ['PROCESSING'],
  PROCESSING: ['PACKED'],
  PACKED: ['SHIPPED'],
  SHIPPED: ['OUT_FOR_DELIVERY', 'DELIVERED'],
  OUT_FOR_DELIVERY: ['DELIVERED'],
};

export function OrderDetailView({ id }: { id: string }) {
  const can = useCan();
  const q = useAdminQuery<AdminOrderDetail>(`/admin/orders/${id}`);
  const cancel = useConfirm<true>();
  const status = useDialog<{ shipmentId: string; to: string }>();
  const refund = useDialog<true>();
  const [courier, setCourier] = useState({ courierName: '', awbCode: '', trackingUrl: '', note: '', weightGrams: '' });
  const [refundForm, setRefundForm] = useState({ amount: '', reason: '' });
  const cancelM = useAdminMutation<string>({ request: (reason) => ({ path: `/admin/orders/${id}/cancel`, body: { reason } }), success: 'Order cancelled — stock released and refund started where applicable', onSuccess: () => cancel.close() });
  const statusM = useAdminMutation<{ shipmentId: string; to: string }>({
    request: (v) => ({
      path: `/admin/shipments/${v.shipmentId}/status`,
      body: {
        to: v.to,
        note: courier.note || undefined,
        ...(v.to === 'SHIPPED' && courier.courierName ? { courierName: courier.courierName, awbCode: courier.awbCode || undefined, trackingUrl: courier.trackingUrl || undefined } : {}),
        ...(v.to === 'PACKED' && courier.weightGrams ? { weightGrams: Number(courier.weightGrams) } : {}),
      },
    }),
    success: (_r, v) => `Shipment moved to ${STATUS_LABELS[v.to as OrderStatus]}`,
    onSuccess: () => status.close(),
  });
  const refundM = useAdminMutation<void>({
    request: () => ({ path: `/admin/orders/${id}/refund`, body: { amountPaise: rupeesInputToPaise(refundForm.amount) ?? 0, reason: refundForm.reason } }),
    success: 'Refund created',
    onSuccess: () => refund.close(),
  });

  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <ErrorState title="Couldn’t load this order" description={q.error?.message} onRetry={() => q.refetch()} />;
  const o = q.data;
  const cancellable = o.items.some((i) => i.canCancel);
  const a = o.shippingAddress;

  return (
    <div>
      <PageHeader
        back={{ href: '/admin/orders', label: 'Orders' }}
        title={`Order ${o.orderNumber}`}
        description={`Placed ${formatDateTime(o.placedAt)} by ${o.customer.name}`}
        meta={
          <div className="flex flex-wrap gap-2">
            <StatusBadge status={o.status} />
            <StatusBadge status={o.paymentStatus} label={`${o.paymentMethod === 'COD' ? 'COD' : 'Razorpay'} · ${o.paymentStatus.toLowerCase().replace('_', ' ')}`} />
          </div>
        }
        actions={
          <div className="flex gap-2">
            {can('refunds.manage') && o.paymentStatus !== 'PENDING' && (
              <Button variant="outline" onClick={() => { setRefundForm({ amount: '', reason: '' }); refund.open(true); }}>
                <RefreshCw className="size-4" /> Refund
              </Button>
            )}
            {can('orders.manage') && cancellable && (
              <Button variant="danger" onClick={() => cancel.open(true)}>
                <Ban className="size-4" /> Cancel order
              </Button>
            )}
          </div>
        }
      />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {o.shipments.map((s) => (
            <Panel
              key={s.id}
              title={`Shipment · ${s.seller.storeName}`}
              description={s.courierName ? `${s.courierName}${s.awbCode ? ` · AWB ${s.awbCode}` : ''}` : `${s.provider === 'SHIPROCKET' ? 'Shiprocket' : 'Manual shipping'}`}
              action={
                <div className="flex items-center gap-2">
                  <StatusBadge status={s.status} />
                  {can('orders.manage') &&
                    (NEXT_ADMIN_STATUS[s.status] ?? []).map((to) => (
                      <Button key={to} size="sm" variant="subtle" onClick={() => { setCourier({ courierName: '', awbCode: '', trackingUrl: '', note: '', weightGrams: '' }); status.open({ shipmentId: s.id, to }); }}>
                        {to === 'SHIPPED' ? <Truck className="size-4" /> : <PackageCheck className="size-4" />} {STATUS_LABELS[to]}
                      </Button>
                    ))}
                </div>
              }
            >
              <ul className="divide-y divide-gray-100">
                {o.items
                  .filter((i) => s.itemIds.includes(i.id))
                  .map((i) => (
                    <li key={i.id} className="flex items-center justify-between gap-3 py-3">
                      <TitleCell image={i.imageUrl} title={i.title} subtitle={`${i.variantTitle ? `${i.variantTitle} · ` : ''}SKU ${i.sku} · Qty ${i.quantity} · GST ${i.gstRateBps / 100}%`} />
                      <div className="text-right">
                        <div className="font-semibold">{formatINR(i.netPaise)}</div>
                        <StatusBadge status={i.status} />
                      </div>
                    </li>
                  ))}
              </ul>
              {s.events.length > 0 && (
                <ol className="mt-3 space-y-2 border-l-2 border-brand-100 pl-4">
                  {s.events.map((e, idx) => (
                    <li key={idx} className="text-sm">
                      <span className="font-semibold text-navy-900">{e.description}</span>
                      <span className="ml-2 text-xs text-gray-500">
                        {formatDateTime(e.occurredAt)}
                        {e.location ? ` · ${e.location}` : ''}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
              {s.invoice && (
                <button type="button" className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-600 hover:underline" onClick={() => downloadFromApi(`/admin/invoices/${s.invoice!.id}/pdf`, `${s.invoice!.invoiceNumber}.pdf`)}>
                  <Download className="size-4" /> GST invoice {s.invoice.invoiceNumber}
                </button>
              )}
            </Panel>
          ))}
          {o.payments.length > 0 && (
            <Panel title="Payments">
              <ul className="divide-y divide-gray-100 text-sm">
                {o.payments.map((p) => (
                  <li key={p.id} className="flex items-center justify-between py-2.5">
                    <div>
                      <div className="font-semibold">{p.provider === 'COD' ? 'Cash on Delivery' : `Razorpay${p.method ? ` · ${p.method.toUpperCase()}` : ''}`}</div>
                      <div className="text-xs text-gray-500">{p.providerPaymentId ?? 'No provider id'} · {formatDateTime(p.createdAt)}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-semibold">{formatINR(p.amountPaise)}</div>
                      <StatusBadge status={p.status} />
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {o.refunds.length > 0 && (
            <Panel title="Refunds">
              <ul className="divide-y divide-gray-100 text-sm">
                {o.refunds.map((r) => (
                  <li key={r.id} className="flex items-center justify-between py-2.5">
                    <span>{r.reason ?? 'Refund'}</span>
                    <span className="flex items-center gap-2 font-semibold">
                      {formatINR(r.amountPaise)} <StatusBadge status={r.status} />
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
        <div className="space-y-5">
          <Panel title="Customer">
            <DetailList
              items={[
                { label: 'Name', value: o.customer.name },
                { label: 'Email', value: o.customer.email ?? '—' },
                { label: 'Phone', value: o.customer.phone ?? '—' },
              ]}
            />
            <Link href={`/admin/customers?q=${encodeURIComponent(o.customer.email ?? o.customer.name)}`} className="mt-3 inline-block text-sm font-semibold text-brand-600 hover:underline">
              View customer
            </Link>
          </Panel>
          <Panel title="Delivery address">
            <p className="text-sm leading-6 text-gray-700">
              <span className="font-semibold text-navy-900">{a.name}</span>
              <br />
              {a.line1}
              {a.line2 ? `, ${a.line2}` : ''}
              {a.landmark ? `, near ${a.landmark}` : ''}
              <br />
              {a.city}, {a.state} {a.pincode}
              <br />
              {a.phone}
            </p>
          </Panel>
          <Panel title="Price summary">
            <DetailList
              items={[
                { label: 'Items (MRP)', value: money(o.summary.itemsMrpPaise) },
                { label: 'Product discount', value: `− ${money(o.summary.productDiscountPaise)}` },
                { label: `Coupon${o.summary.couponCode ? ` (${o.summary.couponCode})` : ''}`, value: `− ${money(o.summary.couponDiscountPaise)}`, hidden: !o.summary.couponDiscountPaise },
                { label: 'Shipping', value: o.summary.shippingPaise ? money(o.summary.shippingPaise) : 'Free' },
                { label: 'COD fee', value: money(o.summary.codFeePaise), hidden: !o.summary.codFeePaise },
                { label: 'GST included', value: money(o.summary.taxIncludedPaise) },
                { label: 'Order total', value: <span className="text-base font-bold">{money(o.summary.totalPaise)}</span> },
              ]}
            />
          </Panel>
          {o.cancelReason && (
            <Panel title="Cancellation">
              <p className="text-sm text-gray-700">{o.cancelReason}</p>
            </Panel>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={cancel.isOpen}
        onOpenChange={(v) => !v && cancel.close()}
        title="Cancel this order?"
        description="All items that have not shipped yet are cancelled, stock is released and prepaid amounts are refunded automatically."
        confirmLabel="Cancel order"
        reason={{ label: 'Reason (shown to the customer)', placeholder: 'e.g. Item unavailable from seller' }}
        loading={cancelM.isPending}
        onConfirm={(reason) => cancelM.mutate(reason)}
      />
      {status.value && (
        <FormDialog
          open={status.isOpen}
          onOpenChange={(v) => !v && status.close()}
          title={`Mark shipment ${STATUS_LABELS[status.value.to as OrderStatus].toLowerCase()}`}
          submitLabel="Update status"
          loading={statusM.isPending}
          onSubmit={() => statusM.mutate(status.value!)}
        >
          {status.value.to === 'SHIPPED' && (
            <>
              <Field label="Courier" htmlFor="sh-courier">
                <Input id="sh-courier" value={courier.courierName} onChange={(e) => setCourier({ ...courier, courierName: e.target.value })} placeholder="e.g. Delhivery" />
              </Field>
              <Field label="AWB / tracking number" htmlFor="sh-awb">
                <Input id="sh-awb" value={courier.awbCode} onChange={(e) => setCourier({ ...courier, awbCode: e.target.value })} />
              </Field>
              <Field label="Tracking URL" htmlFor="sh-url">
                <Input id="sh-url" value={courier.trackingUrl} onChange={(e) => setCourier({ ...courier, trackingUrl: e.target.value })} placeholder="https://" />
              </Field>
            </>
          )}
          {status.value.to === 'PACKED' && (
            <Field label="Package weight (grams)" htmlFor="sh-weight">
              <Input id="sh-weight" type="number" value={courier.weightGrams} onChange={(e) => setCourier({ ...courier, weightGrams: e.target.value })} />
            </Field>
          )}
          <Field label="Note for the tracking timeline" htmlFor="sh-note">
            <Input id="sh-note" value={courier.note} onChange={(e) => setCourier({ ...courier, note: e.target.value })} />
          </Field>
        </FormDialog>
      )}
      <FormDialog open={refund.isOpen} onOpenChange={(v) => !v && refund.close()} title="Create refund" description="Prepaid orders refund to the original payment method; COD orders create a manual bank/UPI refund." submitLabel="Create refund" loading={refundM.isPending} onSubmit={() => refundM.mutate()}>
        <Field label="Amount (₹)" htmlFor="rf-amount" required>
          <Input id="rf-amount" inputMode="decimal" value={refundForm.amount} onChange={(e) => setRefundForm({ ...refundForm, amount: e.target.value })} />
        </Field>
        <Field label="Reason" htmlFor="rf-reason" required>
          <Textarea id="rf-reason" value={refundForm.reason} onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })} />
        </Field>
      </FormDialog>
    </div>
  );
}

// ── Returns ──────────────────────────────────────────────────────────────────
export function ReturnsView() {
  const list = usePaged<AdminReturnView>('/admin/returns', ['status', 'orderNumber'], 20);
  const reject = useConfirm<AdminReturnView>();
  const act = useAdminMutation<{ id: string; action: 'approve' | 'picked-up' | 'receive' }>({
    request: (v) => ({ path: `/admin/returns/${v.id}/${v.action}`, body: {} }),
    success: (_r, v) => (v.action === 'approve' ? 'Return approved' : v.action === 'receive' ? 'Return received — refund started' : 'Marked as picked up'),
  });
  const rejectM = useAdminMutation<{ id: string; reason: string }>({ request: (v) => ({ path: `/admin/returns/${v.id}/reject`, body: { reason: v.reason } }), success: 'Return rejected', onSuccess: () => reject.close() });
  const columns: Column<AdminReturnView>[] = [
    { key: 'item', header: 'Item', primary: true, cell: (r) => <TitleCell image={r.imageUrl} title={r.productTitle} subtitle={`Order ${r.orderNumber} · Qty ${r.quantity}`} /> },
    { key: 'reason', header: 'Reason', cell: (r) => <span className="text-gray-700">{RETURN_REASON_LABELS[r.reason as ReturnReason] ?? r.reason}</span> },
    { key: 'customer', header: 'Customer', hideOnMobile: true, cell: (r) => r.customer?.name ?? '—' },
    { key: 'refund', header: 'Refund', align: 'right', cell: (r) => money(r.refundAmountPaise) },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
    { key: 'date', header: 'Requested', hideOnMobile: true, cell: (r) => formatDate(r.createdAt) },
  ];
  return (
    <div>
      <PageHeader title="Returns" description="Customer return requests across sellers. Approve, track pickup and receive returns to trigger refunds." />
      <FilterBar keys={['status', 'orderNumber']}>
        <TabFilter param="status" options={[{ value: '', label: 'All' }, { value: 'REQUESTED', label: 'Requested' }, { value: 'APPROVED', label: 'Approved' }, { value: 'PICKED_UP', label: 'Picked up' }, { value: 'RECEIVED', label: 'Received' }, { value: 'REFUNDED', label: 'Refunded' }, { value: 'REJECTED', label: 'Rejected' }]} />
        <SearchFilter param="orderNumber" placeholder="Order number…" />
      </FilterBar>
      <DataTable
        caption="Returns"
        rows={list.data?.items}
        columns={columns}
        rowKey={(r) => r.id}
        loading={list.isLoading}
        error={list.error}
        onRetry={() => list.refetch()}
        page={list.page}
        totalPages={list.data?.totalPages}
        total={list.data?.total}
        onPage={list.onPage}
        empty={{ title: 'No return requests', description: 'Returns raised by customers appear here.' }}
        rowActions={(r) => [
          { label: 'Open order', icon: <Eye />, onSelect: () => (window.location.href = `/admin/orders/${r.orderId}`) },
          { label: 'Approve', icon: <Check />, onSelect: () => act.mutate({ id: r.id, action: 'approve' }), hidden: r.status !== 'REQUESTED' },
          { label: 'Reject', icon: <X />, danger: true, onSelect: () => reject.open(r), hidden: r.status !== 'REQUESTED' },
          { label: 'Mark picked up', icon: <Truck />, onSelect: () => act.mutate({ id: r.id, action: 'picked-up' }), hidden: r.status !== 'APPROVED' },
          { label: 'Mark received & refund', icon: <PackageCheck />, onSelect: () => act.mutate({ id: r.id, action: 'receive' }), hidden: !['APPROVED', 'PICKED_UP', 'RECEIVED'].includes(r.status) },
        ]}
      />
      <ConfirmDialog
        open={reject.isOpen}
        onOpenChange={(v) => !v && reject.close()}
        title="Reject this return?"
        confirmLabel="Reject return"
        reason={{ label: 'Reason (shown to the customer)' }}
        loading={rejectM.isPending}
        onConfirm={(reason) => reject.target && rejectM.mutate({ id: reject.target.id, reason })}
      />
    </div>
  );
}

// ── Refunds ──────────────────────────────────────────────────────────────────
export function RefundsView() {
  const list = usePaged<AdminRefundView>('/admin/refunds', ['status', 'method', 'orderNumber'], 20);
  const mark = useDialog<AdminRefundView>();
  const [reference, setReference] = useState('');
  const markM = useAdminMutation<{ id: string }>({ request: (v) => ({ path: `/admin/refunds/${v.id}/mark-processed`, body: { reference } }), success: 'Refund marked as processed', onSuccess: () => mark.close() });
  const retryM = useAdminMutation<string>({ request: (id) => ({ path: `/admin/refunds/${id}/retry` }), success: 'Refund retried with Razorpay' });
  const columns: Column<AdminRefundView>[] = [
    { key: 'order', header: 'Order', primary: true, cell: (r) => <TitleCell title={r.orderNumber} subtitle={r.customer.name} /> },
    { key: 'amount', header: 'Amount', align: 'right', cell: (r) => <span className="font-semibold">{formatINR(r.amountPaise)}</span> },
    { key: 'method', header: 'Method', cell: (r) => (r.method === 'RAZORPAY' ? 'Razorpay (to source)' : 'Manual (bank / UPI)') },
    { key: 'reason', header: 'Reason', hideOnMobile: true, cell: (r) => <span className="text-gray-600">{r.reason ?? '—'}</span> },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
    { key: 'date', header: 'Created', hideOnMobile: true, cell: (r) => formatDate(r.createdAt) },
  ];
  return (
    <div>
      <PageHeader title="Refunds" description="Automatic and manual refunds. COD refunds are paid by bank or UPI transfer and marked processed with the UTR." />
      <FilterBar keys={['status', 'method', 'orderNumber']}>
        <TabFilter param="status" options={[{ value: '', label: 'All' }, { value: 'PENDING', label: 'Pending' }, { value: 'PROCESSED', label: 'Processed' }, { value: 'FAILED', label: 'Failed' }]} />
        <SelectFilter param="method" label="Method" options={[{ value: 'RAZORPAY', label: 'Razorpay' }, { value: 'MANUAL', label: 'Manual' }]} allLabel="All methods" />
        <SearchFilter param="orderNumber" placeholder="Order number…" />
      </FilterBar>
      <DataTable
        caption="Refunds"
        rows={list.data?.items}
        columns={columns}
        rowKey={(r) => r.id}
        loading={list.isLoading}
        error={list.error}
        onRetry={() => list.refetch()}
        page={list.page}
        totalPages={list.data?.totalPages}
        total={list.data?.total}
        onPage={list.onPage}
        empty={{ title: 'No refunds yet' }}
        rowActions={(r) => [
          { label: 'Open order', icon: <Eye />, onSelect: () => (window.location.href = `/admin/orders/${r.orderId}`) },
          { label: 'Mark processed (UTR)', icon: <Check />, onSelect: () => { setReference(''); mark.open(r); }, hidden: !(r.method === 'MANUAL' && r.status === 'PENDING') },
          { label: 'Retry refund', icon: <RefreshCw />, onSelect: () => retryM.mutate(r.id), hidden: !(r.method === 'RAZORPAY' && r.status === 'FAILED') },
        ]}
      />
      <FormDialog open={mark.isOpen} onOpenChange={(v) => !v && mark.close()} title="Mark refund processed" description={mark.value ? `${formatINR(mark.value.amountPaise)} to ${mark.value.customer.name}` : undefined} submitLabel="Mark processed" loading={markM.isPending} onSubmit={() => mark.value && markM.mutate({ id: mark.value.id })}>
        <Field label="Bank / UPI reference (UTR)" htmlFor="utr" required>
          <Input id="utr" value={reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
      </FormDialog>
    </div>
  );
}

// ── Invoices ─────────────────────────────────────────────────────────────────
export function InvoicesView() {
  const list = usePaged<AdminInvoiceRow>('/admin/invoices', ['q', 'from', 'to'], 25);
  const columns: Column<AdminInvoiceRow>[] = [
    { key: 'no', header: 'Invoice', primary: true, cell: (i) => <TitleCell title={i.invoiceNumber} subtitle={`FY ${i.financialYear} · ${formatDate(i.issuedAt)}`} /> },
    { key: 'order', header: 'Order', cell: (i) => <Link className="font-semibold text-brand-600 hover:underline" href={`/admin/orders/${i.orderId}`}>{i.orderNumber}</Link> },
    { key: 'seller', header: 'Seller', hideOnMobile: true, cell: (i) => <TitleCell title={i.seller.storeName} subtitle={i.seller.gstin ?? 'Unregistered'} /> },
    { key: 'buyer', header: 'Buyer', hideOnMobile: true, cell: (i) => `${i.buyerName} · ${i.placeOfSupply}` },
    { key: 'tax', header: 'GST', align: 'right', hideOnMobile: true, cell: (i) => money(i.cgstPaise + i.sgstPaise + i.igstPaise) },
    { key: 'total', header: 'Total', align: 'right', cell: (i) => <span className="font-semibold">{money(i.totalPaise)}</span> },
  ];
  return (
    <div>
      <PageHeader title="GST invoices" description="Tax invoices issued per seller shipment, numbered per seller per financial year." />
      <FilterBar keys={['from', 'to']}>
        <DateRangeFilter />
      </FilterBar>
      <DataTable
        caption="Invoices"
        rows={list.data?.items}
        columns={columns}
        rowKey={(i) => i.id}
        loading={list.isLoading}
        error={list.error}
        onRetry={() => list.refetch()}
        page={list.page}
        totalPages={list.data?.totalPages}
        total={list.data?.total}
        onPage={list.onPage}
        empty={{ title: 'No invoices yet', description: 'Invoices are generated when sellers pack a shipment.' }}
        rowActions={(i) => [{ label: 'Download PDF', icon: <Download />, onSelect: () => downloadFromApi(`/admin/invoices/${i.id}/pdf`, `${i.invoiceNumber}.pdf`) }]}
      />
    </div>
  );
}

// ── Coupons ──────────────────────────────────────────────────────────────────
interface CouponForm {
  id?: string;
  code: string;
  description: string;
  type: 'PERCENT' | 'FLAT' | 'FREE_SHIPPING';
  value: string;
  maxDiscount: string;
  minOrder: string;
  usageLimit: string;
  usagePerUser: string;
  firstOrderOnly: boolean;
  endsAt: string;
}

export function CouponsView() {
  const list = usePaged<CouponView>('/admin/coupons', ['status', 'search', 'scope'], 20);
  const dlg = useDialog<true>();
  const deact = useConfirm<CouponView>();
  const [f, setF] = useState<CouponForm>({ code: '', description: '', type: 'PERCENT', value: '10', maxDiscount: '', minOrder: '0', usageLimit: '', usagePerUser: '1', firstOrderOnly: false, endsAt: '' });
  const save = useAdminMutation<void>({
    request: () => {
      const value = f.type === 'PERCENT' ? Math.round(Number(f.value) * 100) : f.type === 'FLAT' ? (rupeesInputToPaise(f.value) ?? 0) : 0;
      const body = {
        code: f.code.toUpperCase(),
        description: f.description || undefined,
        type: f.type,
        value,
        maxDiscountPaise: f.maxDiscount ? rupeesInputToPaise(f.maxDiscount) : null,
        minOrderPaise: rupeesInputToPaise(f.minOrder || '0') ?? 0,
        usageLimit: f.usageLimit ? Number(f.usageLimit) : null,
        usagePerUser: Number(f.usagePerUser || '1'),
        firstOrderOnly: f.firstOrderOnly,
        endsAt: f.endsAt ? new Date(`${f.endsAt}T23:59:59+05:30`).toISOString() : null,
        isActive: true,
      };
      return f.id ? { path: `/admin/coupons/${f.id}`, method: 'PATCH', body } : { path: '/admin/coupons', body };
    },
    success: f.id ? 'Coupon updated' : 'Coupon created',
    onSuccess: () => dlg.close(),
  });
  const deactM = useAdminMutation<string>({ request: (id) => ({ path: `/admin/coupons/${id}/deactivate` }), success: 'Coupon deactivated', onSuccess: () => deact.close() });
  const columns: Column<CouponView>[] = [
    { key: 'code', header: 'Code', primary: true, cell: (c) => <TitleCell title={<span className="font-mono">{c.code}</span>} subtitle={c.label || c.description || ''} /> },
    { key: 'scope', header: 'Funded by', hideOnMobile: true, cell: (c) => c.seller?.storeName ?? 'RSHUB' },
    { key: 'min', header: 'Min order', align: 'right', hideOnMobile: true, cell: (c) => money(c.minOrderPaise) },
    { key: 'usage', header: 'Used', align: 'right', cell: (c) => `${c.usedCount}${c.usageLimit ? ` / ${c.usageLimit}` : ''}` },
    { key: 'ends', header: 'Ends', hideOnMobile: true, cell: (c) => (c.endsAt ? formatDate(c.endsAt) : 'No end date') },
    { key: 'status', header: 'Status', cell: (c) => <StatusBadge status={c.status} /> },
  ];
  return (
    <div>
      <PageHeader
        title="Coupons"
        description="Platform-funded and seller-funded offers. Limits are enforced atomically at checkout."
        actions={
          <Button variant="secondary" onClick={() => { setF({ code: '', description: '', type: 'PERCENT', value: '10', maxDiscount: '', minOrder: '0', usageLimit: '', usagePerUser: '1', firstOrderOnly: false, endsAt: '' }); dlg.open(true); }}>
            <Plus className="size-4" /> New coupon
          </Button>
        }
      />
      <FilterBar keys={['status', 'search', 'scope']}>
        <TabFilter param="status" options={[{ value: '', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'upcoming', label: 'Upcoming' }, { value: 'expired', label: 'Expired' }, { value: 'exhausted', label: 'Exhausted' }, { value: 'inactive', label: 'Inactive' }]} />
        <SearchFilter param="search" placeholder="Search code…" />
        <SelectFilter param="scope" label="Funded by" options={[{ value: 'platform', label: 'RSHUB' }, { value: 'seller', label: 'Sellers' }]} allLabel="Everyone" />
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
        empty={{ title: 'No coupons found' }}
        rowActions={(c) => [
          {
            label: 'Edit',
            icon: <Pencil />,
            onSelect: () => {
              setF({
                id: c.id,
                code: c.code,
                description: c.description ?? '',
                type: c.type,
                value: c.type === 'PERCENT' ? String(c.value / 100) : c.type === 'FLAT' ? String(c.value / 100) : '0',
                maxDiscount: c.maxDiscountPaise ? String(c.maxDiscountPaise / 100) : '',
                minOrder: String(c.minOrderPaise / 100),
                usageLimit: c.usageLimit ? String(c.usageLimit) : '',
                usagePerUser: String(c.usagePerUser),
                firstOrderOnly: c.firstOrderOnly,
                endsAt: c.endsAt ? c.endsAt.slice(0, 10) : '',
              });
              dlg.open(true);
            },
          },
          { label: 'Deactivate', icon: <Ban />, danger: true, onSelect: () => deact.open(c), hidden: !c.isActive },
        ]}
      />
      <FormDialog open={dlg.isOpen} onOpenChange={(v) => !v && dlg.close()} title={f.id ? `Edit ${f.code}` : 'New coupon'} loading={save.isPending} onSubmit={() => save.mutate()} size="lg">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Code" htmlFor="cp-code" required hint="3–32 letters/digits">
            <Input id="cp-code" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} disabled={!!f.id} />
          </Field>
          <Field label="Type" htmlFor="cp-type">
            <Select id="cp-type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as CouponForm['type'] })}>
              <option value="PERCENT">Percentage off</option>
              <option value="FLAT">Flat amount off</option>
              <option value="FREE_SHIPPING">Free shipping</option>
            </Select>
          </Field>
          {f.type !== 'FREE_SHIPPING' && (
            <Field label={f.type === 'PERCENT' ? 'Discount (%)' : 'Discount (₹)'} htmlFor="cp-value" required>
              <Input id="cp-value" inputMode="decimal" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} />
            </Field>
          )}
          {f.type === 'PERCENT' && (
            <Field label="Max discount (₹)" htmlFor="cp-max">
              <Input id="cp-max" inputMode="decimal" value={f.maxDiscount} onChange={(e) => setF({ ...f, maxDiscount: e.target.value })} />
            </Field>
          )}
          <Field label="Minimum order (₹)" htmlFor="cp-min">
            <Input id="cp-min" inputMode="decimal" value={f.minOrder} onChange={(e) => setF({ ...f, minOrder: e.target.value })} />
          </Field>
          <Field label="Total usage limit" htmlFor="cp-limit" hint="Leave empty for unlimited">
            <Input id="cp-limit" type="number" value={f.usageLimit} onChange={(e) => setF({ ...f, usageLimit: e.target.value })} />
          </Field>
          <Field label="Uses per customer" htmlFor="cp-per">
            <Input id="cp-per" type="number" value={f.usagePerUser} onChange={(e) => setF({ ...f, usagePerUser: e.target.value })} />
          </Field>
          <Field label="Valid until" htmlFor="cp-ends">
            <Input id="cp-ends" type="date" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} />
          </Field>
        </div>
        <Field label="Description (shown to customers)" htmlFor="cp-desc">
          <Input id="cp-desc" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.firstOrderOnly} onChange={(e) => setF({ ...f, firstOrderOnly: e.target.checked })} className="size-4 rounded border-gray-300" />
          First order only
        </label>
      </FormDialog>
      <ConfirmDialog open={deact.isOpen} onOpenChange={(v) => !v && deact.close()} title="Deactivate coupon?" description={deact.target ? `${deact.target.code} will stop working at checkout immediately.` : undefined} confirmLabel="Deactivate" loading={deactM.isPending} onConfirm={() => deact.target && deactM.mutate(deact.target.id)} />
    </div>
  );
}

export { Badge };
