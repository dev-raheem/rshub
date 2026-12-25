'use client';

import { formatINR, PERMISSIONS, type Permission } from '@rshub/shared';
import { Ban, Check, Eye, FileText, Plus, RotateCcw, ShieldCheck, UserCog, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/empty-state';
import { Field, Input } from '@/components/ui/input';
import { api, errorMessage } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/utils';
import { toast } from 'sonner';
import { useAdminMutation, useAdminQuery, useCan } from '../hooks/use-admin';
import { ConfirmDialog, useConfirm } from '../kit/confirm-dialog';
import { DataTable, type Column } from '../kit/data-table';
import { FilterBar, SearchFilter, TabFilter } from '../kit/filter-bar';
import { PageHeader } from '../kit/page-header';
import { PageSkeleton } from '../kit/page-skeleton';
import { DetailList, Panel } from '../kit/panel';
import { StatusBadge } from '../kit/status-badge';
import { humanize } from '../lib/format';
import type { AdminCustomerListItem, AdminSellerDetail, AdminSellerListItem, RoleView, SignedDocumentUrl, StaffMemberView } from '../lib/types';
import { FormDialog, money, TitleCell, useDialog, usePaged } from './common';

// ── Customers ────────────────────────────────────────────────────────────────
export function CustomersView() {
  const can = useCan();
  const list = usePaged<AdminCustomerListItem>('/admin/customers', ['q', 'status', 'sort'], 20);
  const suspend = useConfirm<AdminCustomerListItem>();
  const suspendM = useAdminMutation<{ id: string; reason: string }>({ request: (v) => ({ path: `/admin/customers/${v.id}/suspend`, body: { reason: v.reason } }), success: 'Account suspended and signed out everywhere', onSuccess: () => suspend.close() });
  const reactivateM = useAdminMutation<string>({ request: (id) => ({ path: `/admin/customers/${id}/reactivate` }), success: 'Account reactivated' });
  const columns: Column<AdminCustomerListItem>[] = [
    { key: 'name', header: 'Customer', primary: true, sortValue: (c) => c.name, cell: (c) => <TitleCell title={c.name} subtitle={c.email ?? c.phone ?? ''} /> },
    { key: 'orders', header: 'Orders', align: 'right', sortValue: (c) => c.orderCount, cell: (c) => c.orderCount },
    { key: 'spent', header: 'Total spent', align: 'right', sortValue: (c) => c.totalSpentPaise, cell: (c) => <span className="font-semibold">{formatINR(c.totalSpentPaise)}</span> },
    { key: 'last', header: 'Last order', hideOnMobile: true, cell: (c) => (c.lastOrderAt ? formatDate(c.lastOrderAt) : '—') },
    { key: 'joined', header: 'Joined', hideOnMobile: true, sortValue: (c) => c.createdAt, cell: (c) => formatDate(c.createdAt) },
    { key: 'status', header: 'Status', cell: (c) => <StatusBadge status={c.status} /> },
  ];
  return (
    <div>
      <PageHeader title="Customers" description="Shoppers on RSHUB with their order history. Suspending an account signs it out on every device." />
      <FilterBar keys={['q', 'status']}>
        <TabFilter param="status" options={[{ value: '', label: 'All' }, { value: 'ACTIVE', label: 'Active' }, { value: 'SUSPENDED', label: 'Suspended' }]} />
        <SearchFilter placeholder="Name, email or phone…" />
      </FilterBar>
      <DataTable
        caption="Customers"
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
        empty={{ title: 'No customers found' }}
        rowActions={(c) => [
          { label: 'Suspend account', icon: <Ban />, danger: true, onSelect: () => suspend.open(c), hidden: !can('customers.manage') || c.status !== 'ACTIVE' },
          { label: 'Reactivate', icon: <RotateCcw />, onSelect: () => reactivateM.mutate(c.id), hidden: !can('customers.manage') || c.status !== 'SUSPENDED' },
        ]}
      />
      <ConfirmDialog
        open={suspend.isOpen}
        onOpenChange={(v) => !v && suspend.close()}
        title="Suspend this account?"
        description={suspend.target ? `${suspend.target.name} will be signed out everywhere and cannot sign in until reactivated.` : undefined}
        confirmLabel="Suspend"
        reason={{ label: 'Internal reason', placeholder: 'e.g. Repeated fraudulent COD orders' }}
        loading={suspendM.isPending}
        onConfirm={(reason) => suspend.target && suspendM.mutate({ id: suspend.target.id, reason })}
      />
    </div>
  );
}

// ── Sellers ──────────────────────────────────────────────────────────────────
export function SellersView() {
  const list = usePaged<AdminSellerListItem>('/admin/sellers', ['status', 'search'], 20);
  const columns: Column<AdminSellerListItem>[] = [
    { key: 'store', header: 'Store', primary: true, sortValue: (s) => s.storeName, cell: (s) => <TitleCell title={s.storeName} subtitle={`${s.legalName} · ${s.pickupCity}, ${s.pickupState}`} /> },
    { key: 'gstin', header: 'GSTIN', hideOnMobile: true, cell: (s) => <span className="font-mono text-xs">{s.gstin ?? '—'}</span> },
    { key: 'products', header: 'Products', align: 'right', cell: (s) => `${s.activeProductCount} / ${s.productCount}` },
    { key: 'gmv', header: 'GMV', align: 'right', sortValue: (s) => s.gmvPaise, cell: (s) => money(s.gmvPaise) },
    { key: 'rating', header: 'Rating', align: 'right', hideOnMobile: true, cell: (s) => (s.ratingAvg ? `${s.ratingAvg.toFixed(1)} ★` : '—') },
    { key: 'status', header: 'Status', cell: (s) => <StatusBadge status={s.status} /> },
  ];
  return (
    <div>
      <PageHeader title="Sellers" description="Seller onboarding and KYC verification. Sellers can only sell after approval." />
      <FilterBar keys={['status', 'search']}>
        <TabFilter param="status" options={[{ value: '', label: 'All' }, { value: 'PENDING_REVIEW', label: 'Awaiting review' }, { value: 'APPROVED', label: 'Approved' }, { value: 'DRAFT', label: 'Draft' }, { value: 'REJECTED', label: 'Rejected' }, { value: 'SUSPENDED', label: 'Suspended' }]} />
        <SearchFilter param="search" placeholder="Store, GSTIN, email…" />
      </FilterBar>
      <DataTable
        caption="Sellers"
        rows={list.data?.items}
        columns={columns}
        rowKey={(s) => s.id}
        rowHref={(s) => `/admin/sellers/${s.id}`}
        loading={list.isLoading}
        error={list.error}
        onRetry={() => list.refetch()}
        page={list.page}
        totalPages={list.data?.totalPages}
        total={list.data?.total}
        onPage={list.onPage}
        empty={{ title: 'No sellers found' }}
      />
    </div>
  );
}

export function SellerDetailView({ id }: { id: string }) {
  const can = useCan();
  const q = useAdminQuery<AdminSellerDetail>(`/admin/sellers/${id}`);
  const decide = useConfirm<'reject' | 'suspend'>();
  const docReject = useConfirm<string>();
  const action = useAdminMutation<{ action: 'approve' | 'reject' | 'suspend' | 'reinstate'; reason?: string }>({
    request: (v) => ({ path: `/admin/sellers/${id}/${v.action}`, body: v.reason ? { reason: v.reason } : {} }),
    success: (_r, v) => ({ approve: 'Seller approved — they can now sell on RSHUB', reject: 'Seller rejected', suspend: 'Seller suspended — products hidden', reinstate: 'Seller reinstated' })[v.action],
    onSuccess: () => decide.close(),
  });
  const reviewDoc = useAdminMutation<{ docId: string; status: 'APPROVED' | 'REJECTED'; note?: string }>({
    request: (v) => ({ path: `/admin/sellers/${id}/documents/${v.docId}/review`, body: { status: v.status, note: v.note } }),
    success: (_r, v) => (v.status === 'APPROVED' ? 'Document approved' : 'Document rejected'),
    onSuccess: () => docReject.close(),
  });
  const openDoc = async (docId: string) => {
    try {
      const r = await api<SignedDocumentUrl>(`/admin/sellers/${id}/documents/${docId}/url`);
      window.open(r.url, '_blank', 'noopener');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <ErrorState title="Couldn’t load seller" description={q.error?.message} onRetry={() => q.refetch()} />;
  const s = q.data;
  return (
    <div>
      <PageHeader
        back={{ href: '/admin/sellers', label: 'Sellers' }}
        title={s.storeName}
        description={`${s.legalName} · ${humanize(s.businessType)} · joined ${formatDate(s.createdAt)}`}
        meta={<StatusBadge status={s.status} />}
        actions={
          can('sellers.manage') && (
            <div className="flex flex-wrap gap-2">
              {s.status === 'PENDING_REVIEW' && (
                <>
                  <Button variant="secondary" loading={action.isPending} onClick={() => action.mutate({ action: 'approve' })}>
                    <Check className="size-4" /> Approve seller
                  </Button>
                  <Button variant="outline" onClick={() => decide.open('reject')}>
                    <X className="size-4" /> Reject
                  </Button>
                </>
              )}
              {s.status === 'APPROVED' && (
                <Button variant="danger" onClick={() => decide.open('suspend')}>
                  <Ban className="size-4" /> Suspend
                </Button>
              )}
              {s.status === 'SUSPENDED' && (
                <Button variant="secondary" onClick={() => action.mutate({ action: 'reinstate' })}>
                  <RotateCcw className="size-4" /> Reinstate
                </Button>
              )}
            </div>
          )
        }
      />
      {s.rejectionReason && <p className="mb-4 rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger-500">Rejection reason: {s.rejectionReason}</p>}
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Panel title="KYC documents" description="Open documents through short-lived signed links (every view is audit-logged).">
            {s.documents.length === 0 ? (
              <p className="text-sm text-gray-500">No documents uploaded yet.</p>
            ) : (
              <ul className="divide-y divide-gray-100">
                {s.documents.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="flex items-center gap-3">
                      <FileText className="size-5 text-brand-600" />
                      <div>
                        <div className="font-semibold">{humanize(d.type)}</div>
                        <div className="text-xs text-gray-500">
                          {d.fileName} · uploaded {formatDate(d.uploadedAt)}
                          {d.reviewNote ? ` · ${d.reviewNote}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={d.status} />
                      <Button size="sm" variant="ghost" onClick={() => openDoc(d.id)}>
                        <Eye className="size-4" /> View
                      </Button>
                      {can('sellers.manage') && d.status === 'PENDING' && (
                        <>
                          <Button size="sm" variant="subtle" onClick={() => reviewDoc.mutate({ docId: d.id, status: 'APPROVED' })}>
                            <Check className="size-4" /> Approve
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => docReject.open(d.id)}>
                            <X className="size-4" /> Reject
                          </Button>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Business">
            <DetailList
              cols={2}
              items={[
                { label: 'GSTIN', value: s.gstin ?? 'Not registered' },
                { label: 'PAN', value: s.panMasked },
                { label: 'Email', value: s.email },
                { label: 'Phone', value: s.phone },
                { label: 'Pickup address', value: `${s.pickupAddress.line1}${s.pickupAddress.line2 ? `, ${s.pickupAddress.line2}` : ''}, ${s.pickupAddress.city}, ${s.pickupAddress.state} ${s.pickupAddress.pincode}` },
                { label: 'Bank', value: `${s.bank.bankName} · ${s.bank.accountNumberMasked} · ${s.bank.ifsc}` },
                { label: 'Account holder', value: s.bank.accountHolder },
                { label: 'Approved', value: s.approvedAt ? formatDateTime(s.approvedAt) : '—' },
              ]}
            />
          </Panel>
          {s.description && (
            <Panel title="Store description">
              <p className="text-sm leading-6 text-gray-700">{s.description}</p>
            </Panel>
          )}
        </div>
        <div className="space-y-5">
          <Panel title="Performance">
            <DetailList
              items={[
                { label: 'Products', value: `${s.stats.activeProductCount} live / ${s.stats.productCount}` },
                { label: 'Orders', value: s.stats.orderCount },
                { label: 'GMV', value: money(s.stats.gmvPaise) },
                { label: 'Open returns', value: s.stats.openReturns },
                { label: 'Rating', value: s.ratingAvg ? `${s.ratingAvg.toFixed(1)} ★` : '—' },
              ]}
            />
          </Panel>
          <Panel title="Onboarding checklist">
            <ul className="space-y-2 text-sm">
              {s.checklist.items.map((item) => (
                <li key={item.key} className="flex items-center gap-2">
                  {item.done ? <Check className="size-4 text-success-500" /> : <X className="size-4 text-gray-300" />}
                  <span className={item.done ? 'text-navy-900' : 'text-gray-500'}>{item.label}</span>
                  {item.documentStatus && item.documentStatus !== 'APPROVED' && <StatusBadge status={item.documentStatus} className="ml-auto" />}
                </li>
              ))}
            </ul>
            {s.checklist.missingDocuments.length > 0 && (
              <p className="mt-3 text-xs text-gray-500">Missing documents: {s.checklist.missingDocuments.map((d) => humanize(d)).join(', ')}</p>
            )}
          </Panel>
          <Panel title="Account owner">
            <DetailList items={[{ label: 'Name', value: s.user.name }, { label: 'Email', value: s.user.email ?? '—' }, { label: 'Phone', value: s.user.phone ?? '—' }]} />
          </Panel>
        </div>
      </div>
      <ConfirmDialog
        open={decide.isOpen}
        onOpenChange={(v) => !v && decide.close()}
        title={decide.target === 'suspend' ? 'Suspend this seller?' : 'Reject this seller?'}
        description={decide.target === 'suspend' ? 'All their products disappear from the storefront immediately. Payouts are held.' : 'The seller sees your reason and can fix their details and resubmit.'}
        confirmLabel={decide.target === 'suspend' ? 'Suspend seller' : 'Reject seller'}
        reason={{ label: 'Reason (shared with the seller)' }}
        loading={action.isPending}
        onConfirm={(reason) => decide.target && action.mutate({ action: decide.target, reason })}
      />
      <ConfirmDialog
        open={docReject.isOpen}
        onOpenChange={(v) => !v && docReject.close()}
        title="Reject document?"
        confirmLabel="Reject document"
        reason={{ label: 'What needs fixing?', placeholder: 'e.g. The PAN image is blurred; upload a clear scan.' }}
        loading={reviewDoc.isPending}
        onConfirm={(note) => docReject.target && reviewDoc.mutate({ docId: docReject.target, status: 'REJECTED', note })}
      />
    </div>
  );
}

// ── Staff & roles ────────────────────────────────────────────────────────────
export function StaffView() {
  const roles = useAdminQuery<RoleView[]>('/admin/roles');
  const staff = usePaged<StaffMemberView>('/admin/staff', ['q'], 20);
  const invite = useDialog<true>();
  const edit = useDialog<StaffMemberView>();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [roleKeys, setRoleKeys] = useState<string[]>([]);
  const staffRoles = (roles.data ?? []).filter((r) => r.permissions.length > 0);
  const inviteM = useAdminMutation<void>({ request: () => ({ path: '/admin/staff', body: { email, name: name || undefined, roleKeys } }), success: 'Staff member added — an invite email was sent if they are new', onSuccess: () => invite.close() });
  const editM = useAdminMutation<{ userId: string }>({ request: (v) => ({ path: `/admin/staff/${v.userId}/roles`, method: 'PATCH', body: { roleKeys } }), success: 'Roles updated', onSuccess: () => edit.close() });
  const toggleRole = (key: string) => setRoleKeys((r) => (r.includes(key) ? r.filter((k) => k !== key) : [...r, key]));
  const roleCheckboxes = (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-navy-800">Roles</legend>
      <div className="space-y-2">
        {staffRoles.map((r) => (
          <label key={r.id} className="flex items-start gap-2 rounded-xl border border-gray-200 p-3 text-sm">
            <input type="checkbox" className="mt-0.5 size-4" checked={roleKeys.includes(r.key)} onChange={() => toggleRole(r.key)} />
            <span>
              <span className="font-semibold">{r.name}</span>
              <span className="block text-xs text-gray-500">{r.description ?? `${r.permissions.length} permissions`}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
  const columns: Column<StaffMemberView>[] = [
    { key: 'name', header: 'Staff member', primary: true, cell: (u) => <TitleCell title={u.name} subtitle={u.email ?? u.phone ?? ''} /> },
    { key: 'roles', header: 'Roles', cell: (u) => <div className="flex flex-wrap gap-1">{u.roles.filter((r) => r.isStaffRole).map((r) => <StatusBadge key={r.id} status="ACTIVE" label={r.name} />)}</div> },
    { key: 'perm', header: 'Permissions', align: 'right', hideOnMobile: true, cell: (u) => u.permissions.length },
    { key: 'last', header: 'Last sign-in', hideOnMobile: true, cell: (u) => (u.invitePending ? 'Invite pending' : u.lastLoginAt ? formatDateTime(u.lastLoginAt) : '—') },
    { key: 'status', header: 'Status', cell: (u) => <StatusBadge status={u.status} /> },
  ];
  return (
    <div className="space-y-8">
      <div>
        <PageHeader
          title="Staff & roles"
          description="Role-based access for the RSHUB team. Only a Super Admin can grant Super Admin, and nobody can change their own roles."
          actions={
            <Button variant="secondary" onClick={() => { setEmail(''); setName(''); setRoleKeys([]); invite.open(true); }}>
              <Plus className="size-4" /> Add staff member
            </Button>
          }
        />
        <FilterBar keys={['q']}>
          <SearchFilter placeholder="Search staff…" />
        </FilterBar>
        <DataTable
          caption="Staff"
          rows={staff.data?.items}
          columns={columns}
          rowKey={(u) => u.id}
          loading={staff.isLoading}
          error={staff.error}
          onRetry={() => staff.refetch()}
          page={staff.page}
          totalPages={staff.data?.totalPages}
          onPage={staff.onPage}
          empty={{ title: 'No staff yet' }}
          rowActions={(u) => [{ label: 'Change roles', icon: <UserCog />, onSelect: () => { setRoleKeys(u.roles.filter((r) => r.isStaffRole).map((r) => r.key)); edit.open(u); } }]}
        />
      </div>
      <Panel title="Roles" description="System roles ship with RSHUB; their permissions define what each team can do.">
        {roles.isLoading ? (
          <p className="text-sm text-gray-500">Loading roles…</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {staffRoles.map((r) => (
              <div key={r.id} className="rounded-xl border border-gray-200 p-4">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 font-semibold">
                    <ShieldCheck className="size-4 text-brand-600" /> {r.name}
                  </span>
                  <span className="text-xs text-gray-500">{r.userCount} user{r.userCount === 1 ? '' : 's'}</span>
                </div>
                <p className="mt-1 text-xs text-gray-500">{r.description}</p>
                <div className="mt-3 flex flex-wrap gap-1">
                  {r.permissions.slice(0, 10).map((p) => (
                    <span key={p} title={PERMISSIONS[p as Permission]} className="rounded-md bg-gray-100 px-1.5 py-0.5 font-mono text-[0.65rem] text-gray-600">
                      {p}
                    </span>
                  ))}
                  {r.permissions.length > 10 && <span className="text-xs text-gray-500">+{r.permissions.length - 10} more</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
      <FormDialog open={invite.isOpen} onOpenChange={(v) => !v && invite.close()} title="Add staff member" description="Existing accounts get the roles added; new people receive a set-password email." submitLabel="Add" loading={inviteM.isPending} onSubmit={() => inviteM.mutate()}>
        <Field label="Email" htmlFor="st-email" required>
          <Input id="st-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Name" htmlFor="st-name">
          <Input id="st-name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        {roleCheckboxes}
      </FormDialog>
      <FormDialog open={edit.isOpen} onOpenChange={(v) => !v && edit.close()} title={edit.value ? `Roles for ${edit.value.name}` : 'Roles'} submitLabel="Save roles" loading={editM.isPending} onSubmit={() => edit.value && editM.mutate({ userId: edit.value.id })}>
        {roleCheckboxes}
      </FormDialog>
    </div>
  );
}
