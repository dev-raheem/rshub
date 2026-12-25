'use client';

import { GST_RATE_OPTIONS_BPS, type ProductStatus } from '@rshub/shared';
import { Check, ExternalLink, Pencil, Plus, Star, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { formatDate } from '@/lib/utils';
import { useAdminMutation, useAdminQuery, useCan } from '../hooks/use-admin';
import { ConfirmDialog, useConfirm } from '../kit/confirm-dialog';
import { DataTable, type Column } from '../kit/data-table';
import { FilterBar, SearchFilter, TabFilter } from '../kit/filter-bar';
import { SingleImageUpload } from '../kit/image-uploader';
import { PageHeader } from '../kit/page-header';
import { StatusBadge } from '../kit/status-badge';
import { Switch } from '../kit/switch';
import type { AdminBrandView, AdminCategoryView, InventoryItemView, ManagedProductListItem } from '../lib/types';
import { FormDialog, money, TitleCell, useDialog, usePaged } from './common';

// ── Products & moderation ────────────────────────────────────────────────────
const PRODUCT_TABS: { value: string; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'PENDING_REVIEW', label: 'Pending review' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'ARCHIVED', label: 'Archived' },
];

export function ProductsView({ moderation = false }: { moderation?: boolean }) {
  const can = useCan();
  const list = usePaged<ManagedProductListItem>('/admin/products', ['status', 'q', 'featured'], 20, moderation ? { status: 'PENDING_REVIEW' } : {});
  const reject = useConfirm<ManagedProductListItem>();
  const archive = useConfirm<ManagedProductListItem>();
  const approveM = useAdminMutation<string>({ request: (id) => ({ path: `/admin/products/${id}/approve` }), success: 'Product approved and live on RSHUB' });
  const rejectM = useAdminMutation<{ id: string; reason: string }>({
    request: (v) => ({ path: `/admin/products/${v.id}/reject`, body: { reason: v.reason } }),
    success: 'Product rejected — the seller has been notified',
    onSuccess: () => reject.close(),
  });
  const featureM = useAdminMutation<{ id: string; isFeatured: boolean }>({
    request: (v) => ({ path: `/admin/products/${v.id}/feature`, body: { isFeatured: v.isFeatured } }),
    success: (_r, v) => (v.isFeatured ? 'Marked as featured' : 'Removed from featured'),
  });
  const archiveM = useAdminMutation<string>({ request: (id) => ({ path: `/admin/products/${id}/archive` }), success: 'Product archived', onSuccess: () => archive.close() });

  const columns: Column<ManagedProductListItem>[] = [
    {
      key: 'title',
      header: 'Product',
      primary: true,
      sortValue: (p) => p.title,
      cell: (p) => <TitleCell image={p.imageUrl} title={p.title} subtitle={`${p.category.name}${p.brand ? ` · ${p.brand.name}` : ''}`} />,
    },
    { key: 'seller', header: 'Seller', hideOnMobile: true, cell: (p) => <span className="text-gray-700">{p.seller.storeName}</span> },
    { key: 'price', header: 'Price', align: 'right', sortValue: (p) => p.minPricePaise, cell: (p) => <span className="font-semibold">{money(p.minPricePaise)}</span> },
    { key: 'stock', header: 'Stock', align: 'right', sortValue: (p) => p.totalStock, cell: (p) => <span className={p.totalStock === 0 ? 'font-semibold text-danger-500' : ''}>{p.totalStock}</span> },
    { key: 'sold', header: 'Sold', align: 'right', hideOnMobile: true, sortValue: (p) => p.soldCount, cell: (p) => p.soldCount },
    {
      key: 'status',
      header: 'Status',
      cell: (p) => (
        <div className="flex items-center gap-1.5">
          <StatusBadge status={p.status} />
          {p.isFeatured && <Star className="size-4 fill-amber-400 text-amber-400" aria-label="Featured" />}
        </div>
      ),
    },
    { key: 'updated', header: 'Updated', hideOnMobile: true, sortValue: (p) => p.updatedAt, cell: (p) => <span className="text-gray-500">{formatDate(p.updatedAt)}</span> },
  ];

  return (
    <div>
      <PageHeader
        title={moderation ? 'Moderation queue' : 'Products'}
        description={moderation ? 'New and edited seller listings waiting for approval, oldest first.' : 'Every listing across all sellers. Approve, reject, feature or archive products.'}
      />
      <FilterBar keys={moderation ? ['q'] : ['status', 'q', 'featured']}>
        {!moderation && <TabFilter param="status" options={PRODUCT_TABS} />}
        <SearchFilter placeholder="Search title, SKU…" />
      </FilterBar>
      <DataTable
        caption="Products"
        rows={list.data?.items}
        columns={columns}
        rowKey={(p) => p.id}
        loading={list.isLoading}
        error={list.error}
        onRetry={() => list.refetch()}
        page={list.page}
        totalPages={list.data?.totalPages}
        total={list.data?.total}
        onPage={list.onPage}
        empty={{ title: moderation ? 'Nothing to review' : 'No products found', description: moderation ? 'All seller listings have been reviewed.' : 'Try a different filter.' }}
        rowActions={(p) => [
          { label: 'View on store', icon: <ExternalLink />, onSelect: () => window.open(`/p/${p.slug}`, '_blank'), hidden: p.status !== 'ACTIVE' },
          { label: 'Approve', icon: <Check />, onSelect: () => approveM.mutate(p.id), hidden: !can('catalog.moderate') || p.status !== ('PENDING_REVIEW' satisfies ProductStatus) },
          { label: 'Reject', icon: <X />, danger: true, onSelect: () => reject.open(p), hidden: !can('catalog.moderate') || p.status !== 'PENDING_REVIEW' },
          { label: p.isFeatured ? 'Remove from featured' : 'Feature on homepage', icon: <Star />, onSelect: () => featureM.mutate({ id: p.id, isFeatured: !p.isFeatured }), hidden: !can('catalog.manage') || p.status !== 'ACTIVE' },
          { label: 'Archive', icon: <Trash2 />, danger: true, onSelect: () => archive.open(p), hidden: !can('catalog.manage') || p.status === 'ARCHIVED' },
        ]}
      />
      <ConfirmDialog
        open={reject.isOpen}
        onOpenChange={(o) => !o && reject.close()}
        title="Reject this listing?"
        description={reject.target ? `“${reject.target.title}” by ${reject.target.seller.storeName}. The seller sees your reason and can fix and resubmit.` : undefined}
        confirmLabel="Reject listing"
        reason={{ label: 'Reason for rejection', placeholder: 'e.g. Images show a third-party logo; please upload original product photos.' }}
        loading={rejectM.isPending}
        onConfirm={(reason) => reject.target && rejectM.mutate({ id: reject.target.id, reason })}
      />
      <ConfirmDialog
        open={archive.isOpen}
        onOpenChange={(o) => !o && archive.close()}
        title="Archive this product?"
        description="It will be removed from the storefront. Order history is kept."
        confirmLabel="Archive"
        loading={archiveM.isPending}
        onConfirm={() => archive.target && archiveM.mutate(archive.target.id)}
      />
    </div>
  );
}

// ── Categories ───────────────────────────────────────────────────────────────
interface CategoryForm {
  id?: string;
  name: string;
  parentId: string;
  description: string;
  imageUrl: string | null;
  gstRateBps: number;
  hsnCode: string;
  sortOrder: number;
  isActive: boolean;
}

export function CategoriesView() {
  const q = useAdminQuery<AdminCategoryView[] | { items: AdminCategoryView[] }>('/admin/categories', { pageSize: 200 });
  const rows = Array.isArray(q.data) ? q.data : q.data?.items;
  const dlg = useDialog<CategoryForm>();
  const del = useConfirm<AdminCategoryView>();
  const [form, setForm] = useState<CategoryForm | null>(null);
  const save = useAdminMutation<CategoryForm>({
    request: (f) => ({
      path: f.id ? `/admin/categories/${f.id}` : '/admin/categories',
      method: f.id ? 'PATCH' : 'POST',
      body: {
        name: f.name,
        parentId: f.parentId || null,
        description: f.description || null,
        imageUrl: f.imageUrl,
        gstRateBps: f.gstRateBps,
        hsnCode: f.hsnCode || null,
        sortOrder: f.sortOrder,
        isActive: f.isActive,
      },
    }),
    success: (_r, f) => (f.id ? 'Category updated' : 'Category created'),
    onSuccess: () => dlg.close(),
  });
  const remove = useAdminMutation<string>({ request: (id) => ({ path: `/admin/categories/${id}`, method: 'DELETE' }), success: 'Category deleted', onSuccess: () => del.close() });
  const openForm = (f: CategoryForm) => {
    setForm(f);
    dlg.open(f);
  };
  const byId = new Map((rows ?? []).map((c) => [c.id, c]));

  const columns: Column<AdminCategoryView>[] = [
    {
      key: 'name',
      header: 'Category',
      primary: true,
      cell: (c) => (
        <div style={{ paddingLeft: c.depth * 20 }}>
          <TitleCell image={c.imageUrl} title={c.name} subtitle={c.depth ? `in ${byId.get(c.parentId ?? '')?.name ?? '—'}` : 'Top level'} />
        </div>
      ),
    },
    { key: 'gst', header: 'Default GST', align: 'right', cell: (c) => `${c.gstRateBps / 100}%` },
    { key: 'hsn', header: 'HSN', hideOnMobile: true, cell: (c) => c.hsnCode ?? '—' },
    { key: 'products', header: 'Products', align: 'right', cell: (c) => `${c.publicProductCount} live / ${c.productCount}` },
    { key: 'status', header: 'Status', cell: (c) => <StatusBadge status={c.isActive ? 'ACTIVE' : 'INACTIVE'} label={c.isActive ? 'Visible' : 'Hidden'} /> },
  ];

  return (
    <div>
      <PageHeader
        title="Categories"
        description="Unlimited category tree. GST and HSN here are defaults for new products."
        actions={
          <Button variant="secondary" onClick={() => openForm({ name: '', parentId: '', description: '', imageUrl: null, gstRateBps: 1800, hsnCode: '', sortOrder: 0, isActive: true })}>
            <Plus className="size-4" /> New category
          </Button>
        }
      />
      <DataTable
        caption="Categories"
        rows={rows}
        columns={columns}
        rowKey={(c) => c.id}
        loading={q.isLoading}
        error={q.error}
        onRetry={() => q.refetch()}
        empty={{ title: 'No categories yet' }}
        rowActions={(c) => [
          {
            label: 'Edit',
            icon: <Pencil />,
            onSelect: () =>
              openForm({ id: c.id, name: c.name, parentId: c.parentId ?? '', description: c.description ?? '', imageUrl: c.imageUrl, gstRateBps: c.gstRateBps, hsnCode: c.hsnCode ?? '', sortOrder: c.sortOrder, isActive: c.isActive }),
          },
          { label: 'Add subcategory', icon: <Plus />, onSelect: () => openForm({ name: '', parentId: c.id, description: '', imageUrl: null, gstRateBps: c.gstRateBps, hsnCode: c.hsnCode ?? '', sortOrder: 0, isActive: true }) },
          { label: 'Delete', icon: <Trash2 />, danger: true, onSelect: () => del.open(c), hidden: c.productCount > 0 || c.childCount > 0 },
        ]}
      />
      {form && (
        <FormDialog open={dlg.isOpen} onOpenChange={(o) => !o && dlg.close()} title={form.id ? 'Edit category' : 'New category'} loading={save.isPending} onSubmit={() => save.mutate(form)}>
          <Field label="Name" htmlFor="cat-name" required>
            <Input id="cat-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Parent category" htmlFor="cat-parent">
            <Select id="cat-parent" value={form.parentId} onChange={(e) => setForm({ ...form, parentId: e.target.value })}>
              <option value="">— Top level —</option>
              {(rows ?? [])
                .filter((c) => c.id !== form.id)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {'— '.repeat(c.depth)}
                    {c.name}
                  </option>
                ))}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Default GST rate" htmlFor="cat-gst">
              <Select id="cat-gst" value={form.gstRateBps} onChange={(e) => setForm({ ...form, gstRateBps: Number(e.target.value) })}>
                {GST_RATE_OPTIONS_BPS.map((b) => (
                  <option key={b} value={b}>
                    {b / 100}%
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="HSN code" htmlFor="cat-hsn">
              <Input id="cat-hsn" value={form.hsnCode} inputMode="numeric" onChange={(e) => setForm({ ...form, hsnCode: e.target.value })} />
            </Field>
          </div>
          <Field label="Description" htmlFor="cat-desc">
            <Textarea id="cat-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </Field>
          <SingleImageUpload value={form.imageUrl} onChange={(url) => setForm({ ...form, imageUrl: url })} purpose="category" label="Category image" />
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Visible on storefront</span>
            <Switch checked={form.isActive} onCheckedChange={(v: boolean) => setForm({ ...form, isActive: v })} label="Visible on storefront" />
          </div>
        </FormDialog>
      )}
      <ConfirmDialog
        open={del.isOpen}
        onOpenChange={(o) => !o && del.close()}
        title="Delete category?"
        description={del.target ? `“${del.target.name}” has no products or subcategories.` : undefined}
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={() => del.target && remove.mutate(del.target.id)}
      />
    </div>
  );
}

// ── Brands ───────────────────────────────────────────────────────────────────
interface BrandForm {
  id?: string;
  name: string;
  description: string;
  logoUrl: string | null;
  isFeatured: boolean;
  isActive: boolean;
}

export function BrandsView() {
  const list = usePaged<AdminBrandView>('/admin/brands', ['q'], 50);
  const dlg = useDialog<BrandForm>();
  const del = useConfirm<AdminBrandView>();
  const [form, setForm] = useState<BrandForm | null>(null);
  const save = useAdminMutation<BrandForm>({
    request: (f) => ({
      path: f.id ? `/admin/brands/${f.id}` : '/admin/brands',
      method: f.id ? 'PATCH' : 'POST',
      body: { name: f.name, description: f.description || null, logoUrl: f.logoUrl, isFeatured: f.isFeatured, isActive: f.isActive },
    }),
    success: (_r, f) => (f.id ? 'Brand updated' : 'Brand created'),
    onSuccess: () => dlg.close(),
  });
  const remove = useAdminMutation<string>({ request: (id) => ({ path: `/admin/brands/${id}`, method: 'DELETE' }), success: 'Brand deleted', onSuccess: () => del.close() });
  const openForm = (f: BrandForm) => {
    setForm(f);
    dlg.open(f);
  };
  const columns: Column<AdminBrandView>[] = [
    { key: 'name', header: 'Brand', primary: true, sortValue: (b) => b.name, cell: (b) => <TitleCell image={b.logoUrl} title={b.name} subtitle={b.slug} /> },
    { key: 'products', header: 'Products', align: 'right', sortValue: (b) => b.productCount, cell: (b) => b.productCount },
    { key: 'featured', header: 'Featured', cell: (b) => (b.isFeatured ? <StatusBadge status="ACTIVE" label="Top brand" /> : <span className="text-gray-400">—</span>) },
    { key: 'status', header: 'Status', cell: (b) => <StatusBadge status={b.isActive ? 'ACTIVE' : 'INACTIVE'} label={b.isActive ? 'Active' : 'Hidden'} /> },
  ];
  return (
    <div>
      <PageHeader
        title="Brands"
        description="Featured brands appear in the homepage “Top brands” strip."
        actions={
          <Button variant="secondary" onClick={() => openForm({ name: '', description: '', logoUrl: null, isFeatured: false, isActive: true })}>
            <Plus className="size-4" /> New brand
          </Button>
        }
      />
      <FilterBar keys={['q']}>
        <SearchFilter placeholder="Search brands…" />
      </FilterBar>
      <DataTable
        caption="Brands"
        rows={list.data?.items}
        columns={columns}
        rowKey={(b) => b.id}
        loading={list.isLoading}
        error={list.error}
        onRetry={() => list.refetch()}
        page={list.page}
        totalPages={list.data?.totalPages}
        total={list.data?.total}
        onPage={list.onPage}
        empty={{ title: 'No brands found' }}
        rowActions={(b) => [
          { label: 'Edit', icon: <Pencil />, onSelect: () => openForm({ id: b.id, name: b.name, description: b.description ?? '', logoUrl: b.logoUrl, isFeatured: b.isFeatured, isActive: b.isActive }) },
          { label: 'Delete', icon: <Trash2 />, danger: true, onSelect: () => del.open(b), hidden: b.productCount > 0 },
        ]}
      />
      {form && (
        <FormDialog open={dlg.isOpen} onOpenChange={(o) => !o && dlg.close()} title={form.id ? 'Edit brand' : 'New brand'} loading={save.isPending} onSubmit={() => save.mutate(form)}>
          <Field label="Name" htmlFor="brand-name" required>
            <Input id="brand-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Description" htmlFor="brand-desc">
            <Textarea id="brand-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </Field>
          <SingleImageUpload value={form.logoUrl} onChange={(url) => setForm({ ...form, logoUrl: url })} purpose="brand" label="Logo" aspect="aspect-[2/1]" />
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Featured (Top brands)</span>
            <Switch checked={form.isFeatured} onCheckedChange={(v: boolean) => setForm({ ...form, isFeatured: v })} label="Featured" />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Active</span>
            <Switch checked={form.isActive} onCheckedChange={(v: boolean) => setForm({ ...form, isActive: v })} label="Active" />
          </div>
        </FormDialog>
      )}
      <ConfirmDialog
        open={del.isOpen}
        onOpenChange={(o) => !o && del.close()}
        title="Delete brand?"
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={() => del.target && remove.mutate(del.target.id)}
      />
    </div>
  );
}

// ── Inventory ────────────────────────────────────────────────────────────────
export function InventoryView() {
  const list = usePaged<InventoryItemView>('/admin/inventory/low-stock', ['q'], 30);
  const dlg = useDialog<InventoryItemView>();
  const [mode, setMode] = useState<'set' | 'delta'>('set');
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const adjust = useAdminMutation<{ variantId: string }>({
    request: (v) => ({ path: `/admin/variants/${v.variantId}/stock`, method: 'PATCH', body: { mode, value: Number(value), note: note || undefined } }),
    success: 'Stock updated',
    onSuccess: () => dlg.close(),
  });
  const columns: Column<InventoryItemView>[] = [
    { key: 'product', header: 'Variant', primary: true, cell: (i) => <TitleCell image={i.product.imageUrl} title={i.product.title} subtitle={`${i.sku}${i.variantTitle ? ` · ${i.variantTitle}` : ''}`} /> },
    { key: 'seller', header: 'Seller', hideOnMobile: true, cell: (i) => i.seller.storeName },
    { key: 'price', header: 'Price', align: 'right', cell: (i) => money(i.pricePaise) },
    {
      key: 'stock',
      header: 'Stock',
      align: 'right',
      sortValue: (i) => i.stock,
      cell: (i) => <span className={i.stock === 0 ? 'font-bold text-danger-500' : i.isLowStock ? 'font-semibold text-amber-600' : ''}>{i.stock === 0 ? 'Out of stock' : `${i.stock} left`}</span>,
    },
    { key: 'threshold', header: 'Alert at', align: 'right', hideOnMobile: true, cell: (i) => i.lowStockThreshold },
  ];
  return (
    <div>
      <PageHeader title="Inventory" description="Variants at or below their low-stock threshold across all sellers, lowest first." />
      <FilterBar keys={['q']}>
        <SearchFilter placeholder="Search product or SKU…" />
      </FilterBar>
      <DataTable
        caption="Low stock"
        rows={list.data?.items}
        columns={columns}
        rowKey={(i) => i.variantId}
        loading={list.isLoading}
        error={list.error}
        onRetry={() => list.refetch()}
        page={list.page}
        totalPages={list.data?.totalPages}
        total={list.data?.total}
        onPage={list.onPage}
        empty={{ title: 'Stock levels look healthy', description: 'No variant is at or below its alert threshold.' }}
        rowActions={(i) => [
          {
            label: 'Adjust stock',
            icon: <Pencil />,
            onSelect: () => {
              setMode('set');
              setValue(String(i.stock));
              setNote('');
              dlg.open(i);
            },
          },
        ]}
      />
      {dlg.value && (
        <FormDialog
          open={dlg.isOpen}
          onOpenChange={(o) => !o && dlg.close()}
          title="Adjust stock"
          description={`${dlg.value.product.title} · ${dlg.value.sku} (now ${dlg.value.stock})`}
          loading={adjust.isPending}
          onSubmit={() => adjust.mutate({ variantId: dlg.value!.variantId })}
        >
          <Field label="Change type" htmlFor="adj-mode">
            <Select id="adj-mode" value={mode} onChange={(e) => setMode(e.target.value as 'set' | 'delta')}>
              <option value="set">Set exact stock</option>
              <option value="delta">Add / remove units (e.g. 10 or -2)</option>
            </Select>
          </Field>
          <Field label={mode === 'set' ? 'New stock' : 'Units to add (negative to remove)'} htmlFor="adj-value" required>
            <Input id="adj-value" type="number" value={value} onChange={(e) => setValue(e.target.value)} />
          </Field>
          <Field label="Note" htmlFor="adj-note" hint="Recorded in the inventory log and audit trail">
            <Input id="adj-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Restock from warehouse" />
          </Field>
        </FormDialog>
      )}
    </div>
  );
}
