'use client';

import { CheckCircle2, ChevronDown, Megaphone, Save, Send, XCircle } from 'lucide-react';
import { Fragment, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/empty-state';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { formatDateTime } from '@/lib/utils';
import { useAdminMutation, useAdminQuery } from '../hooks/use-admin';
import { ConfirmDialog, useConfirm } from '../kit/confirm-dialog';
import { DataTable, type Column } from '../kit/data-table';
import { DateRangeFilter, FilterBar, SearchFilter, TabFilter } from '../kit/filter-bar';
import { JsonDiff } from '../kit/json-diff';
import { PageHeader } from '../kit/page-header';
import { PageSkeleton } from '../kit/page-skeleton';
import { Panel } from '../kit/panel';
import { StatusBadge } from '../kit/status-badge';
import { Switch } from '../kit/switch';
import { humanize } from '../lib/format';
import type { AdminSettingView, AdminSupportTicketDetail, AdminSupportTicketSummary, AuditLogView, DataRequestView } from '../lib/types';
import { TitleCell, usePaged } from './common';

// ── Audit logs ───────────────────────────────────────────────────────────────
export function AuditLogsView() {
  const list = usePaged<AuditLogView>('/admin/audit-logs', ['action', 'entityType', 'entityId', 'from', 'to'], 30);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div>
      <PageHeader title="Audit logs" description="Append-only trail of every admin and seller change and security event: who, what, before/after, IP and request id." />
      <FilterBar keys={['action', 'entityType', 'from', 'to']}>
        <SearchFilter param="action" placeholder="Action prefix, e.g. seller." />
        <SearchFilter param="entityType" placeholder="Entity type, e.g. Product" />
        <DateRangeFilter />
      </FilterBar>
      <Panel bodyClassName="p-0">
        {list.isLoading ? (
          <p className="p-5 text-sm text-gray-500">Loading…</p>
        ) : list.error ? (
          <ErrorState title="Couldn’t load audit logs" description={list.error.message} onRetry={() => list.refetch()} />
        ) : (
          <ul className="divide-y divide-gray-100">
            {(list.data?.items ?? []).map((a) => (
              <li key={a.id}>
                <button type="button" onClick={() => setOpen(open === a.id ? null : a.id)} className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left hover:bg-gray-50" aria-expanded={open === a.id}>
                  <div className="min-w-0">
                    <div className="font-mono text-sm font-semibold text-brand-700">{a.action}</div>
                    <div className="truncate text-xs text-gray-500">
                      {a.actor ? `${a.actor.name}${a.actor.email ? ` (${a.actor.email})` : ''}` : 'System'} · {a.entityType}
                      {a.entityId ? ` ${a.entityId.slice(0, 10)}…` : ''} · {a.ip ?? 'no ip'}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-xs text-gray-500">
                    {formatDateTime(a.createdAt)}
                    <ChevronDown className={`size-4 transition-transform ${open === a.id ? 'rotate-180' : ''}`} />
                  </div>
                </button>
                {open === a.id && (
                  <div className="bg-gray-50 px-5 py-4">
                    <JsonDiff before={a.before} after={a.after} />
                    <p className="mt-2 text-xs text-gray-500">Request {a.requestId ?? '—'} · {a.userAgent ?? ''}</p>
                  </div>
                )}
              </li>
            ))}
            {(list.data?.items ?? []).length === 0 && <li className="p-5 text-sm text-gray-500">No audit entries match.</li>}
          </ul>
        )}
      </Panel>
      {list.data && list.data.totalPages > 1 && (
        <div className="mt-4 flex justify-center gap-2">
          <Button variant="outline" size="sm" disabled={list.page <= 1} onClick={() => list.onPage(list.page - 1)}>
            Previous
          </Button>
          <span className="px-2 py-1.5 text-sm text-gray-500">
            Page {list.page} of {list.data.totalPages}
          </span>
          <Button variant="outline" size="sm" disabled={list.page >= list.data.totalPages} onClick={() => list.onPage(list.page + 1)}>
            Next
          </Button>
        </div>
      )}
    </div>
  );
}

// ── Settings ─────────────────────────────────────────────────────────────────
const SETTING_LABELS: Record<string, { label: string; hint?: string; kind: 'paise' | 'bps' | 'bool' | 'text' | 'object' | 'days' | 'provider' }> = {
  'shipping.freeThresholdPaise': { label: 'Free shipping above (₹)', kind: 'paise' },
  'shipping.feePaise': { label: 'Shipping fee below threshold (₹)', kind: 'paise' },
  'shipping.provider': { label: 'Shipping provider', kind: 'provider', hint: 'MANUAL = sellers enter AWB; SHIPROCKET needs API credentials' },
  'payment.codEnabled': { label: 'Cash on Delivery enabled', kind: 'bool' },
  'payment.codFeePaise': { label: 'COD fee (₹)', kind: 'paise' },
  'payment.codMaxOrderPaise': { label: 'Max COD order value (₹)', kind: 'paise' },
  'payment.razorpayEnabled': { label: 'Online payments (Razorpay) enabled', kind: 'bool' },
  'tax.tcsRateBps': { label: 'GST TCS rate (%)', kind: 'bps', hint: 'Section 52 CGST Act — verify the current rate with your CA' },
  'tax.tdsRateBps': { label: 'Income-tax TDS rate (%)', kind: 'bps', hint: 'Section 194-O — verify the current rate with your CA' },
  'tax.commissionGstRateBps': { label: 'GST on commission (%)', kind: 'bps' },
  'commission.defaultRateBps': { label: 'Default commission (%)', kind: 'bps' },
  'returns.defaultWindowDays': { label: 'Default return window (days)', kind: 'days' },
  'platform.grievanceOfficer': { label: 'Grievance officer', kind: 'object', hint: 'Shown in the footer and /grievance (Consumer Protection E-Commerce Rules 2020)' },
  'platform.legalEntity': { label: 'Legal entity', kind: 'object', hint: 'Company name, GSTIN, CIN and address shown on the storefront' },
};

function toInput(kind: string, v: unknown): string {
  if (kind === 'paise') return String(Number(v) / 100);
  if (kind === 'bps') return String(Number(v) / 100);
  if (kind === 'object') return JSON.stringify(v ?? {}, null, 2);
  return String(v ?? '');
}
function fromInput(kind: string, s: string, bool?: boolean): unknown {
  if (kind === 'bool') return !!bool;
  if (kind === 'paise' || kind === 'bps') return Math.round(Number(s) * 100);
  if (kind === 'days') return Math.round(Number(s));
  if (kind === 'object') return JSON.parse(s);
  return s;
}

function SettingRow({ s }: { s: AdminSettingView }) {
  const meta = SETTING_LABELS[s.key] ?? { label: s.key, kind: 'text' as const };
  const [text, setText] = useState(toInput(meta.kind, s.value));
  const [bool, setBool] = useState(Boolean(s.value));
  const [err, setErr] = useState<string | null>(null);
  const save = useAdminMutation<void>({ request: () => ({ path: `/admin/settings/${encodeURIComponent(s.key)}`, method: 'PUT', body: { value: fromInput(meta.kind, text, bool) } }), success: `${meta.label} saved` });
  const submit = () => {
    try {
      fromInput(meta.kind, text, bool);
      setErr(null);
      save.mutate();
    } catch {
      setErr('Enter valid JSON');
    }
  };
  return (
    <div className="grid gap-3 py-4 md:grid-cols-[1fr_1.2fr_auto] md:items-start">
      <div>
        <div className="font-semibold text-navy-900">{meta.label}</div>
        <div className="text-xs text-gray-500">{meta.hint ?? s.key}</div>
        {!s.isDefault && s.updatedAt && <div className="mt-1 text-xs text-gray-400">Changed {formatDateTime(s.updatedAt)}</div>}
      </div>
      <div>
        {meta.kind === 'bool' ? (
          <Switch checked={bool} onCheckedChange={setBool} label={meta.label} />
        ) : meta.kind === 'provider' ? (
          <Select value={text} onChange={(e) => setText(e.target.value)} aria-label={meta.label}>
            <option value="MANUAL">Manual (seller enters AWB)</option>
            <option value="SHIPROCKET">Shiprocket</option>
          </Select>
        ) : meta.kind === 'object' ? (
          <Textarea value={text} onChange={(e) => setText(e.target.value)} className="min-h-32 font-mono text-xs" aria-label={meta.label} />
        ) : (
          <Input value={text} inputMode="decimal" onChange={(e) => setText(e.target.value)} aria-label={meta.label} />
        )}
        {err && <p className="mt-1 text-xs text-danger-500">{err}</p>}
      </div>
      <Button variant="outline" loading={save.isPending} onClick={submit}>
        <Save className="size-4" /> Save
      </Button>
    </div>
  );
}

export function SettingsView() {
  const q = useAdminQuery<AdminSettingView[]>('/admin/settings');
  if (q.isLoading) return <PageSkeleton />;
  if (q.error) return <ErrorState title="Couldn’t load settings" description={q.error.message} onRetry={() => q.refetch()} />;
  const groups: [string, string[]][] = [
    ['Shipping', ['shipping.freeThresholdPaise', 'shipping.feePaise', 'shipping.provider']],
    ['Payments', ['payment.razorpayEnabled', 'payment.codEnabled', 'payment.codFeePaise', 'payment.codMaxOrderPaise']],
    ['Tax & commission', ['tax.tcsRateBps', 'tax.tdsRateBps', 'tax.commissionGstRateBps', 'commission.defaultRateBps']],
    ['Returns', ['returns.defaultWindowDays']],
    ['Legal & compliance', ['platform.legalEntity', 'platform.grievanceOfficer']],
  ];
  const byKey = new Map((q.data ?? []).map((s) => [s.key, s]));
  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Platform-wide configuration. Every change is audit-logged and takes effect within a minute." />
      {groups.map(([title, keys]) => (
        <Panel key={title} title={title} bodyClassName="divide-y divide-gray-100 py-0">
          {keys.map((k) => {
            const s = byKey.get(k);
            return s ? <SettingRow key={k} s={s} /> : <Fragment key={k} />;
          })}
        </Panel>
      ))}
    </div>
  );
}

// ── Integrations ─────────────────────────────────────────────────────────────
const INTEGRATION_INFO: Record<string, { name: string; purpose: string }> = {
  razorpay: { name: 'Razorpay', purpose: 'UPI, cards, net banking, wallets and refunds' },
  razorpayWebhook: { name: 'Razorpay webhooks', purpose: 'Server-side payment confirmation' },
  smtp: { name: 'Email (SMTP)', purpose: 'Verification, password reset and order emails' },
  msg91: { name: 'SMS OTP (MSG91)', purpose: 'Mobile OTP login (DLT template required)' },
  fcm: { name: 'Push notifications (FCM)', purpose: 'Android and iOS push' },
  s3: { name: 'Object storage (S3/R2)', purpose: 'Product images and KYC documents' },
  shiprocket: { name: 'Shiprocket', purpose: 'Courier AWB, labels and tracking' },
  ai: { name: 'Anthropic Claude', purpose: 'AI shopping, support and admin assistants' },
  sentry: { name: 'Sentry', purpose: 'Error monitoring' },
};

export function IntegrationsView() {
  const q = useAdminQuery<Record<string, { configured: boolean; missingEnv: string[] }>>('/admin/integrations');
  if (q.isLoading) return <PageSkeleton />;
  if (q.error) return <ErrorState title="Couldn’t load integrations" description={q.error.message} onRetry={() => q.refetch()} />;
  return (
    <div>
      <PageHeader title="Integrations" description="Which third-party services are configured on this server. Secrets are never shown — add missing variables to the server environment (.env) and restart the API." />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Object.entries(q.data ?? {}).map(([key, v]) => (
          <Panel key={key}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-bold text-navy-900">{INTEGRATION_INFO[key]?.name ?? key}</div>
                <div className="text-xs text-gray-500">{INTEGRATION_INFO[key]?.purpose}</div>
              </div>
              {v.configured ? <CheckCircle2 className="size-6 text-success-500" aria-label="Configured" /> : <XCircle className="size-6 text-gray-300" aria-label="Not configured" />}
            </div>
            <div className="mt-3">
              {v.configured ? (
                <StatusBadge status="ACTIVE" label="Configured" />
              ) : (
                <div className="text-xs text-gray-600">
                  Missing: <span className="font-mono">{v.missingEnv.join(', ') || '—'}</span>
                </div>
              )}
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}

// ── Data requests (DPDP) ─────────────────────────────────────────────────────
export function DataRequestsView() {
  const list = usePaged<DataRequestView>('/admin/data-requests', ['status', 'type'], 20);
  const complete = useConfirm<DataRequestView>();
  const reject = useConfirm<DataRequestView>();
  const completeM = useAdminMutation<string>({ request: (id) => ({ path: `/admin/data-requests/${id}/complete` }), success: 'Request completed', onSuccess: () => complete.close() });
  const rejectM = useAdminMutation<{ id: string; note: string }>({ request: (v) => ({ path: `/admin/data-requests/${v.id}/reject`, body: { note: v.note } }), success: 'Request rejected', onSuccess: () => reject.close() });
  const columns: Column<DataRequestView>[] = [
    { key: 'user', header: 'Customer', primary: true, cell: (r) => <TitleCell title={r.user.name} subtitle={r.user.email ?? r.user.phone ?? ''} /> },
    { key: 'type', header: 'Request', cell: (r) => (r.type === 'DELETE' ? 'Delete account' : 'Data export') },
    { key: 'date', header: 'Requested', cell: (r) => formatDateTime(r.createdAt) },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
  ];
  return (
    <div>
      <PageHeader title="Data requests" description="DPDP Act requests. Deletion anonymises the account but keeps orders and invoices required by law." />
      <FilterBar keys={['status']}>
        <TabFilter param="status" options={[{ value: '', label: 'All' }, { value: 'PENDING', label: 'Pending' }, { value: 'COMPLETED', label: 'Completed' }, { value: 'REJECTED', label: 'Rejected' }]} />
      </FilterBar>
      <DataTable caption="Data requests" rows={list.data?.items} columns={columns} rowKey={(r) => r.id} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} page={list.page} totalPages={list.data?.totalPages} onPage={list.onPage} empty={{ title: 'No data requests' }}
        rowActions={(r) => [
          { label: r.type === 'DELETE' ? 'Anonymise account' : 'Mark export sent', onSelect: () => complete.open(r), hidden: r.status !== 'PENDING', danger: r.type === 'DELETE' },
          { label: 'Reject', onSelect: () => reject.open(r), hidden: r.status !== 'PENDING' },
        ]}
      />
      <ConfirmDialog open={complete.isOpen} onOpenChange={(v) => !v && complete.close()} title={complete.target?.type === 'DELETE' ? 'Anonymise this account?' : 'Complete export request?'} description={complete.target?.type === 'DELETE' ? 'Name, email, phone, addresses, sessions and browsing data are removed permanently. Orders and invoices are kept for legal retention.' : undefined} confirmLabel="Complete" loading={completeM.isPending} onConfirm={() => complete.target && completeM.mutate(complete.target.id)} />
      <ConfirmDialog open={reject.isOpen} onOpenChange={(v) => !v && reject.close()} title="Reject request?" confirmLabel="Reject" reason={{ label: 'Note to the customer' }} loading={rejectM.isPending} onConfirm={(note) => reject.target && rejectM.mutate({ id: reject.target.id, note })} />
    </div>
  );
}

// ── Support tickets ──────────────────────────────────────────────────────────
export function TicketsView() {
  const list = usePaged<AdminSupportTicketSummary>('/admin/support/tickets', ['status', 'q'], 20);
  const columns: Column<AdminSupportTicketSummary>[] = [
    { key: 'subject', header: 'Ticket', primary: true, cell: (t) => <TitleCell title={t.subject} subtitle={t.lastMessage ? `${t.lastMessage.isStaff ? 'You: ' : ''}${t.lastMessage.body}` : ''} /> },
    { key: 'customer', header: 'Customer', cell: (t) => t.customer.name },
    { key: 'order', header: 'Order', hideOnMobile: true, cell: (t) => t.order?.orderNumber ?? '—' },
    { key: 'updated', header: 'Updated', hideOnMobile: true, cell: (t) => formatDateTime(t.updatedAt) },
    { key: 'status', header: 'Status', cell: (t) => <StatusBadge status={t.status} /> },
  ];
  return (
    <div>
      <PageHeader title="Support tickets" description="Customer tickets, including escalations from the AI support assistant." />
      <FilterBar keys={['status', 'q']}>
        <TabFilter param="status" options={[{ value: '', label: 'All' }, { value: 'OPEN', label: 'Open' }, { value: 'IN_PROGRESS', label: 'In progress' }, { value: 'RESOLVED', label: 'Resolved' }, { value: 'CLOSED', label: 'Closed' }]} />
        <SearchFilter placeholder="Search subject or customer…" />
      </FilterBar>
      <DataTable caption="Tickets" rows={list.data?.items} columns={columns} rowKey={(t) => t.id} rowHref={(t) => `/admin/tickets/${t.id}`} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} page={list.page} totalPages={list.data?.totalPages} onPage={list.onPage} empty={{ title: 'No tickets', description: 'Customer support requests appear here.' }} />
    </div>
  );
}

export function TicketDetailView({ id }: { id: string }) {
  const q = useAdminQuery<AdminSupportTicketDetail>(`/admin/support/tickets/${id}`);
  const [body, setBody] = useState('');
  const reply = useAdminMutation<void>({ request: () => ({ path: `/admin/support/tickets/${id}/messages`, body: { body } }), success: 'Reply sent to the customer', onSuccess: () => setBody('') });
  const setStatus = useAdminMutation<string>({ request: (status) => ({ path: `/admin/support/tickets/${id}`, method: 'PATCH', body: { status } }), success: 'Ticket updated' });
  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <ErrorState title="Couldn’t load ticket" description={q.error?.message} onRetry={() => q.refetch()} />;
  const t = q.data;
  return (
    <div>
      <PageHeader
        back={{ href: '/admin/tickets', label: 'Tickets' }}
        title={t.subject}
        description={`${t.customer.name}${t.order ? ` · Order ${t.order.orderNumber}` : ''}`}
        meta={<StatusBadge status={t.status} />}
        actions={
          <Select value={t.status} onChange={(e) => setStatus.mutate(e.target.value)} aria-label="Ticket status" className="w-44">
            {['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'].map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
          </Select>
        }
      />
      <Panel>
        <ol className="space-y-3">
          {t.messages.map((m) => (
            <li key={m.id} className={m.isStaff ? 'ml-auto max-w-[80%] rounded-2xl rounded-br-sm bg-brand-600 px-4 py-2.5 text-sm text-white' : 'max-w-[80%] rounded-2xl rounded-bl-sm bg-gray-100 px-4 py-2.5 text-sm text-navy-900'}>
              <div className="mb-1 text-xs opacity-75">
                {m.authorName} · {formatDateTime(m.createdAt)}
              </div>
              <div className="whitespace-pre-wrap">{m.body}</div>
            </li>
          ))}
        </ol>
        <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (body.trim()) reply.mutate(); }}>
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write a reply…" aria-label="Reply" className="min-h-12" />
          <Button type="submit" variant="secondary" loading={reply.isPending}>
            <Send className="size-4" /> Send
          </Button>
        </form>
      </Panel>
    </div>
  );
}

// ── Broadcast ────────────────────────────────────────────────────────────────
export function BroadcastView() {
  const [f, setF] = useState({ title: '', body: '', audience: 'ALL', push: true, url: '' });
  const confirm = useConfirm<true>();
  const send = useAdminMutation<void, { sent: number }>({
    request: () => ({ path: '/admin/notifications/broadcast', body: { title: f.title, body: f.body, audience: f.audience, push: f.push, url: f.url || undefined } }),
    success: (r) => `Sent to ${r.sent.toLocaleString('en-IN')} users`,
    onSuccess: () => { confirm.close(); setF({ title: '', body: '', audience: 'ALL', push: true, url: '' }); },
  });
  return (
    <div>
      <PageHeader title="Notifications broadcast" description="Send an in-app (and optional push) notification. The marketing audience respects opt-in consent." />
      <Panel className="max-w-2xl">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); confirm.open(true); }}>
          <Field label="Title" htmlFor="bc-title" required>
            <Input id="bc-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={120} />
          </Field>
          <Field label="Message" htmlFor="bc-body" required>
            <Textarea id="bc-body" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} maxLength={500} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Audience" htmlFor="bc-aud">
              <Select id="bc-aud" value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })}>
                <option value="ALL">Everyone</option>
                <option value="CUSTOMERS">Customers</option>
                <option value="SELLERS">Sellers</option>
                <option value="MARKETING_OPT_IN">Marketing opt-in only</option>
              </Select>
            </Field>
            <Field label="Link (optional)" htmlFor="bc-url">
              <Input id="bc-url" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="/c/fashion" />
            </Field>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-gray-200 p-3">
            <span className="text-sm font-medium">Also send as push notification</span>
            <Switch checked={f.push} onCheckedChange={(v) => setF({ ...f, push: v })} label="Push" />
          </div>
          <Button type="submit" variant="primary" disabled={f.title.trim().length < 3 || f.body.trim().length < 3}>
            <Megaphone className="size-4" /> Review & send
          </Button>
        </form>
      </Panel>
      <ConfirmDialog open={confirm.isOpen} onOpenChange={(v) => !v && confirm.close()} title="Send this broadcast?" description={`“${f.title}” to ${humanize(f.audience).toLowerCase()}. This cannot be undone.`} confirmLabel="Send now" tone="primary" loading={send.isPending} onConfirm={() => send.mutate()} />
    </div>
  );
}
