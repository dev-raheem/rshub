'use client';

import { formatINR, GST_RATE_OPTIONS_BPS, type AiProductContent } from '@rshub/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArrowDown, ArrowUp, Plus, Send, Sparkles, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/empty-state';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { Dialog } from '@/components/ui/dialog';
import { api, ApiError, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useAdminMutation } from '@/components/admin/hooks/use-admin';
import { ConfirmDialog, useConfirm } from '@/components/admin/kit/confirm-dialog';
import { DataTable, type Column } from '@/components/admin/kit/data-table';
import { FilterBar, SearchFilter, TabFilter } from '@/components/admin/kit/filter-bar';
import { GalleryUpload } from '@/components/admin/kit/image-uploader';
import { PageHeader } from '@/components/admin/kit/page-header';
import { PageSkeleton } from '@/components/admin/kit/page-skeleton';
import { Panel } from '@/components/admin/kit/panel';
import { CategorySelect, useBrandOptions, useCategoryOptions } from '@/components/admin/kit/pickers';
import { StatusBadge } from '@/components/admin/kit/status-badge';
import { SwitchRow } from '@/components/admin/kit/switch';
import { TitleCell, usePaged } from '@/components/admin/views/common';
import { CharCount } from '../kit/char-count';
import { ChipInput } from '../kit/chip-input';
import { PRODUCT_STATUS_LABELS } from '../lib/labels';
import { previewDiscount, parseRupeesToPaise } from '../lib/money';
import {
  buildProductPayload,
  draftFromProduct,
  emptyDraft,
  emptySpecGroup,
  emptyVariant,
  moveItem,
  reconcileStock,
  rowKey,
  sectionForPath,
  type ProductDraft,
  type VariantDraft,
} from '../lib/product-form';
import type { ManagedProductDetail, ManagedProductListItem } from '../lib/types';

// ── Product list ─────────────────────────────────────────────────────────────
export function SellerProductsView() {
  const list = usePaged<ManagedProductListItem>('/seller/products', ['status', 'q'], 20);
  const confirm = useConfirm<{ id: string; title: string; action: 'submit' | 'archive' }>();
  const act = useAdminMutation<{ id: string; action: 'submit' | 'archive' }>({
    request: (v) => (v.action === 'submit' ? { path: `/seller/products/${v.id}/submit` } : { path: `/seller/products/${v.id}`, method: 'DELETE' }),
    success: (_r, v) => (v.action === 'submit' ? 'Submitted for review' : 'Product archived'),
    onSuccess: () => confirm.close(),
  });
  const columns: Column<ManagedProductListItem>[] = [
    {
      key: 'product',
      header: 'Product',
      primary: true,
      cell: (p) => (
        <TitleCell
          image={p.imageUrl}
          title={p.title}
          subtitle={
            <>
              {p.category.name}
              {p.brand ? ` · ${p.brand.name}` : ''} · {p.variants.length} variant{p.variants.length === 1 ? '' : 's'}
              {p.status === 'REJECTED' && p.rejectionReason && <span className="mt-0.5 block text-danger-500">Rejected: {p.rejectionReason}</span>}
            </>
          }
        />
      ),
    },
    {
      key: 'price',
      header: 'Price',
      align: 'right',
      sortValue: (p) => p.minPricePaise,
      cell: (p) => (
        <div>
          <div className="font-semibold">{formatINR(p.minPricePaise)}</div>
          {p.mrpPaise > p.minPricePaise && <div className="text-xs text-gray-400 line-through">{formatINR(p.mrpPaise)}</div>}
        </div>
      ),
    },
    {
      key: 'stock',
      header: 'Stock',
      align: 'right',
      sortValue: (p) => p.totalStock,
      cell: (p) => <span className={cn('font-semibold', p.totalStock === 0 ? 'text-danger-500' : p.variants.some((v) => v.isLowStock) ? 'text-amber-600' : '')}>{p.totalStock}</span>,
    },
    { key: 'sold', header: 'Sold', align: 'right', hideOnMobile: true, sortValue: (p) => p.soldCount, cell: (p) => p.soldCount },
    { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} label={PRODUCT_STATUS_LABELS[p.status]} /> },
  ];
  return (
    <div>
      <PageHeader
        title="Products"
        description="Every new listing and every content change is reviewed by RSHUB before it goes live. Price and stock changes apply instantly."
        actions={
          <Button asChild>
            <Link href="/seller/products/new">
              <Plus className="size-4" /> Add product
            </Link>
          </Button>
        }
      />
      <FilterBar keys={['status', 'q']}>
        <TabFilter
          param="status"
          options={[
            { value: '', label: 'All' },
            { value: 'ACTIVE', label: 'Live' },
            { value: 'PENDING_REVIEW', label: 'In review' },
            { value: 'DRAFT', label: 'Drafts' },
            { value: 'REJECTED', label: 'Rejected' },
            { value: 'ARCHIVED', label: 'Archived' },
          ]}
        />
        <SearchFilter placeholder="Title, SKU or ID…" />
      </FilterBar>
      <DataTable
        caption="Products"
        rows={list.data?.items}
        columns={columns}
        rowKey={(p) => p.id}
        rowHref={(p) => `/seller/products/${p.id}`}
        loading={list.isLoading}
        error={list.error}
        onRetry={() => list.refetch()}
        page={list.page}
        totalPages={list.data?.totalPages}
        total={list.data?.total}
        onPage={list.onPage}
        rowActions={(p) => [
          { label: 'Edit', onSelect: () => (window.location.href = `/seller/products/${p.id}`) },
          { label: 'View on store', onSelect: () => window.open(`/p/${p.slug}`, '_blank'), hidden: p.status !== 'ACTIVE' },
          { label: 'Submit for review', onSelect: () => confirm.open({ id: p.id, title: p.title, action: 'submit' }), hidden: !['DRAFT', 'REJECTED'].includes(p.status) },
          { label: 'Archive', danger: true, onSelect: () => confirm.open({ id: p.id, title: p.title, action: 'archive' }), hidden: p.status === 'ARCHIVED' },
        ]}
        empty={{
          title: 'No products yet',
          description: 'Add your first product — it goes live as soon as our catalogue team approves it.',
          action: (
            <Button asChild>
              <Link href="/seller/products/new">Add product</Link>
            </Button>
          ),
        }}
      />
      <ConfirmDialog
        open={confirm.isOpen}
        onOpenChange={(o) => !o && confirm.close()}
        title={confirm.target?.action === 'archive' ? 'Archive this product?' : 'Submit for review?'}
        description={
          confirm.target?.action === 'archive'
            ? `“${confirm.target?.title}” will be removed from the storefront. Past orders are not affected.`
            : `“${confirm.target?.title}” will be sent to the RSHUB catalogue team for approval.`
        }
        confirmLabel={confirm.target?.action === 'archive' ? 'Archive' : 'Submit'}
        tone={confirm.target?.action === 'archive' ? 'danger' : 'primary'}
        loading={act.isPending}
        onConfirm={() => confirm.target && act.mutate({ id: confirm.target.id, action: confirm.target.action })}
      />
    </div>
  );
}

// ── Product editor ───────────────────────────────────────────────────────────
const SECTIONS = [
  { id: 'basics', label: 'Basics' },
  { id: 'description', label: 'Description' },
  { id: 'images', label: 'Images' },
  { id: 'variants', label: 'Variants & pricing' },
  { id: 'specs', label: 'Specifications' },
  { id: 'tax', label: 'Tax & compliance' },
  { id: 'policies', label: 'Policies' },
  { id: 'seo', label: 'Search & SEO' },
] as const;

export function ProductEditorView({ id }: { id?: string }) {
  const q = useQuery({
    queryKey: ['seller', 'products', 'detail', id ?? 'new'],
    queryFn: () => api<ManagedProductDetail>(`/seller/products/${id}`),
    enabled: !!id,
  });
  if (id && q.isLoading) return <PageSkeleton />;
  if (id && (q.error || !q.data)) return <ErrorState title="Couldn’t load this product" description={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  return <ProductEditor key={id ?? 'new'} product={q.data ?? null} />;
}

function ProductEditor({ product }: { product: ManagedProductDetail | null }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [d, setD] = useState<ProductDraft>(() => (product ? draftFromProduct(product) : emptyDraft()));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<'draft' | 'submit' | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const categories = useCategoryOptions();
  const brands = useBrandOptions();
  const set = <K extends keyof ProductDraft>(k: K, v: ProductDraft[K]) => setD((p) => ({ ...p, [k]: v }));
  const setVariant = (i: number, patch: Partial<VariantDraft>) => setD((p) => ({ ...p, variants: p.variants.map((v, j) => (j === i ? { ...v, ...patch } : v)) }));
  const err = (path: string) => errors[path] ?? null;
  const errorSections = useMemo(() => new Set(Object.keys(errors).map(sectionForPath)), [errors]);
  const isLive = product?.status === 'ACTIVE';

  const save = async (mode: 'draft' | 'submit') => {
    const built = buildProductPayload(d);
    if (!built.ok) {
      setErrors(built.errors);
      toast.error('Please fix the highlighted fields');
      const first = Object.keys(built.errors)[0];
      if (first) document.getElementById(`sec-${sectionForPath(first)}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    setErrors({});
    setSaving(mode);
    try {
      let saved: ManagedProductDetail;
      if (!product) {
        saved = await api<ManagedProductDetail>('/seller/products', { method: 'POST', body: { ...built.payload, saveAsDraft: mode === 'draft' } });
      } else {
        const fresh = await api<ManagedProductDetail>(`/seller/products/${product.id}`);
        const variants = reconcileStock(built.payload.variants, d.variants, fresh.variants.map((v) => ({ id: v.id, stock: v.stock })));
        saved = await api<ManagedProductDetail>(`/seller/products/${product.id}`, { method: 'PATCH', body: { ...built.payload, variants } });
        if (mode === 'submit' && ['DRAFT', 'REJECTED'].includes(saved.status)) {
          saved = await api<ManagedProductDetail>(`/seller/products/${product.id}/submit`, { method: 'POST' });
        }
      }
      await qc.invalidateQueries({ queryKey: ['seller'] });
      await qc.invalidateQueries({ queryKey: ['admin'] });
      toast.success(
        saved.status === 'PENDING_REVIEW' ? 'Saved — sent to RSHUB for review' : saved.status === 'DRAFT' ? 'Draft saved' : 'Product updated',
      );
      router.push('/seller/products');
    } catch (e) {
      if (e instanceof ApiError) {
        const fe = e.fieldErrors();
        if (Object.keys(fe).length) setErrors(fe);
      }
      toast.error(errorMessage(e));
    } finally {
      setSaving(null);
    }
  };

  const applyAi = (c: AiProductContent, pick: Record<string, boolean>) => {
    setD((p) => ({
      ...p,
      title: pick.title ? c.seoTitle.slice(0, 200) : p.title,
      description: pick.description ? c.description : p.description,
      highlights: pick.highlights ? c.highlights.slice(0, 12) : p.highlights,
      specifications: pick.specs ? c.specifications.map((g) => ({ key: rowKey('g'), group: g.group, items: g.items.map((i) => ({ key: rowKey('i'), label: i.label, value: i.value })) })) : p.specifications,
      searchKeywords: pick.seo ? c.searchKeywords.slice(0, 30) : p.searchKeywords,
      metaTitle: pick.seo ? c.metaTitle.slice(0, 70) : p.metaTitle,
      metaDescription: pick.seo ? c.metaDescription.slice(0, 170) : p.metaDescription,
    }));
    setAiOpen(false);
    toast.success('AI suggestions applied — review them before saving');
  };

  const categoryName = categories.data?.find((c) => c.id === d.categoryId)?.name;
  const brandName = brands.data?.find((b) => b.id === d.brandId)?.name;

  return (
    <div className="pb-24">
      <PageHeader
        back={{ href: '/seller/products', label: 'Products' }}
        title={product ? 'Edit product' : 'Add a product'}
        description={
          product
            ? isLive
              ? 'This product is live. Changing its title, description, images, specifications, category or brand sends it back for review; price and stock changes apply immediately.'
              : 'Complete the details and submit — our catalogue team reviews listings within 24 hours.'
            : 'Fill in the details below. Fields marked * are required. You can save a draft at any time.'
        }
        meta={product ? <StatusBadge status={product.status} label={PRODUCT_STATUS_LABELS[product.status]} /> : undefined}
        actions={
          <Button variant="subtle" onClick={() => setAiOpen(true)} disabled={d.title.trim().length < 3}>
            <Sparkles className="size-4" /> Write with AI
          </Button>
        }
      />
      {product?.status === 'REJECTED' && product.rejectionReason && (
        <div role="alert" className="mb-5 rounded-2xl border border-danger-50 bg-danger-50/60 px-4 py-3 text-sm text-navy-800">
          <strong>Rejected by RSHUB:</strong> {product.rejectionReason}. Fix the issue and submit again.
        </div>
      )}
      {Object.keys(errors).length > 0 && (
        <div role="alert" className="mb-5 rounded-2xl border border-danger-50 bg-danger-50/60 px-4 py-3 text-sm">
          <p className="font-semibold text-danger-500">Please fix {Object.keys(errors).length} field{Object.keys(errors).length > 1 ? 's' : ''}:</p>
          <ul className="mt-1 list-inside list-disc text-navy-800">
            {Object.entries(errors)
              .slice(0, 8)
              .map(([k, v]) => (
                <li key={k}>
                  <span className="font-mono text-xs text-gray-500">{k}</span> — {v}
                </li>
              ))}
          </ul>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[200px_1fr]">
        <nav aria-label="Form sections" className="hidden lg:block">
          <ul className="sticky top-24 space-y-1 text-sm">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#sec-${s.id}`} className={cn('flex items-center justify-between rounded-lg px-3 py-2 font-medium text-gray-600 hover:bg-gray-100 hover:text-navy-900', errorSections.has(s.id) && 'text-danger-500')}>
                  {s.label}
                  {errorSections.has(s.id) && <span className="size-2 rounded-full bg-danger-500" aria-label="has errors" />}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 space-y-6">
          <Panel id="sec-basics" title="Basics">
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Product title" htmlFor="title" required error={err('title')} className="md:col-span-2" hint="Brand + model + key specs, e.g. “Voltix Nova 5G (8 GB RAM, 128 GB) – Midnight Black”">
                <Input id="title" value={d.title} maxLength={200} aria-invalid={!!err('title')} onChange={(e) => set('title', e.target.value)} />
              </Field>
              <Field label="Category" htmlFor="categoryId" required error={err('categoryId')}>
                <CategorySelect id="categoryId" value={d.categoryId} onChange={(v) => set('categoryId', v)} invalid={!!err('categoryId')} />
              </Field>
              <Field label="Brand" htmlFor="brandId" error={err('brandId')} hint="Leave empty for unbranded / generic products">
                <Select id="brandId" value={d.brandId} onChange={(e) => set('brandId', e.target.value)}>
                  <option value="">No brand</option>
                  {(brands.data ?? []).map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </Panel>

          <Panel id="sec-description" title="Description & highlights">
            <Field label="Description" htmlFor="description" required error={err('description')} hint="At least 20 characters. Describe materials, use, what's in the box and care.">
              <Textarea id="description" rows={8} value={d.description} aria-invalid={!!err('description')} onChange={(e) => set('description', e.target.value)} />
            </Field>
            <div className="mt-1 text-right">
              <CharCount value={d.description} max={20000} min={20} />
            </div>
            <Field label="Key highlights (up to 12)" htmlFor="highlights" error={err('highlights')} className="mt-4" hint="Press Enter after each highlight">
              <ChipInput id="highlights" value={d.highlights} onChange={(v) => set('highlights', v)} max={12} maxLength={200} placeholder="e.g. 5000 mAh battery with 33W fast charging" />
            </Field>
          </Panel>

          <Panel id="sec-images" title="Images" description="Upload 1–10 clear photos on a plain background. The first image is the cover. Images are auto-optimised.">
            <GalleryUpload
              purpose="product"
              max={10}
              value={d.images.map((i) => ({ url: i.url, alt: i.alt }))}
              onChange={(imgs) =>
                set(
                  'images',
                  imgs.map((g) => {
                    const existing = d.images.find((i) => i.url === g.url);
                    return existing ? { ...existing, alt: g.alt ?? existing.alt } : { key: rowKey('img'), url: g.url, alt: g.alt ?? '', variantSku: '' };
                  }),
                )
              }
            />
            {err('images') && <p className="mt-2 text-xs font-medium text-danger-500">{err('images')}</p>}
            {d.images.length > 0 && d.variants.filter((v) => v.sku.trim()).length > 1 && (
              <div className="mt-4 space-y-2">
                <p className="text-sm font-medium text-navy-800">Show an image for a specific variant (optional)</p>
                {d.images.map((img, i) => (
                  <div key={img.key} className="flex items-center gap-3 text-sm">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img.url} alt="" className="size-10 rounded-lg border border-gray-100 object-cover" />
                    <span className="w-16 text-gray-500">Image {i + 1}</span>
                    <Select
                      aria-label={`Variant for image ${i + 1}`}
                      className="h-9 max-w-xs"
                      value={img.variantSku}
                      onChange={(e) => set('images', d.images.map((x) => (x.key === img.key ? { ...x, variantSku: e.target.value } : x)))}
                    >
                      <option value="">All variants</option>
                      {d.variants
                        .filter((v) => v.sku.trim())
                        .map((v) => (
                          <option key={v.key} value={v.sku.trim()}>
                            {v.sku} {v.color ? `· ${v.color}` : ''} {v.size ? `· ${v.size}` : ''}
                          </option>
                        ))}
                    </Select>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel
            id="sec-variants"
            title="Variants, pricing & stock"
            description="Prices are in rupees and include GST. MRP must be at least the selling price."
            action={
              <Button size="sm" variant="outline" onClick={() => set('variants', [...d.variants, emptyVariant(false)])} disabled={d.variants.length >= 100}>
                <Plus className="size-4" /> Add variant
              </Button>
            }
          >
            <div className="space-y-4">
              {d.variants.map((v, i) => {
                const p = `variants.${i}`;
                const off = previewDiscount(parseRupeesToPaise(v.price), parseRupeesToPaise(v.mrp));
                return (
                  <div key={v.key} className={cn('rounded-2xl border p-4', v.isActive ? 'border-gray-200' : 'border-dashed border-gray-300 bg-gray-50')}>
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-semibold text-navy-900">
                        Variant {i + 1}
                        {v.isDefault && <span className="rounded-md bg-brand-50 px-1.5 py-0.5 text-xs text-brand-700">Default</span>}
                        {!v.isActive && <span className="rounded-md bg-gray-200 px-1.5 py-0.5 text-xs text-gray-600">Inactive</span>}
                      </div>
                      <div className="flex items-center gap-1">
                        {!v.isDefault && (
                          <Button size="sm" variant="ghost" onClick={() => set('variants', d.variants.map((x, j) => ({ ...x, isDefault: j === i })))}>
                            Make default
                          </Button>
                        )}
                        {v.id ? (
                          <Button size="sm" variant="ghost" onClick={() => setVariant(i, { isActive: !v.isActive })}>
                            {v.isActive ? 'Deactivate' : 'Activate'}
                          </Button>
                        ) : (
                          d.variants.length > 1 && (
                            <Button size="sm" variant="ghost" aria-label={`Remove variant ${i + 1}`} onClick={() => set('variants', d.variants.filter((_, j) => j !== i).map((x, j, arr) => (arr.some((y) => y.isDefault) ? x : { ...x, isDefault: j === 0 })))}>
                              <Trash2 className="size-4" />
                            </Button>
                          )
                        )}
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <Field label="SKU" htmlFor={`${p}.sku`} required error={err(`${p}.sku`)}>
                        <Input id={`${p}.sku`} value={v.sku} maxLength={64} onChange={(e) => setVariant(i, { sku: e.target.value })} aria-invalid={!!err(`${p}.sku`)} placeholder="e.g. NOVA5G-8-128-BLK" />
                      </Field>
                      <Field label="Colour" htmlFor={`${p}.color`} error={err(`${p}.color`)}>
                        <div className="flex gap-2">
                          <Input id={`${p}.color`} value={v.color} maxLength={40} onChange={(e) => setVariant(i, { color: e.target.value })} placeholder="e.g. Midnight Black" />
                          <input
                            type="color"
                            aria-label="Colour swatch"
                            value={/^#[0-9a-fA-F]{6}$/.test(v.colorHex) ? v.colorHex : '#000000'}
                            onChange={(e) => setVariant(i, { colorHex: e.target.value })}
                            className="h-11 w-12 shrink-0 cursor-pointer rounded-xl border border-gray-300 bg-white p-1"
                          />
                        </div>
                      </Field>
                      <Field label="Size" htmlFor={`${p}.size`} error={err(`${p}.size`)}>
                        <Input id={`${p}.size`} value={v.size} maxLength={40} onChange={(e) => setVariant(i, { size: e.target.value })} placeholder="e.g. M or UK 8" />
                      </Field>
                      <Field label="Variant name" htmlFor={`${p}.title`} error={err(`${p}.title`)} hint="Optional">
                        <Input id={`${p}.title`} value={v.title} maxLength={120} onChange={(e) => setVariant(i, { title: e.target.value })} placeholder="e.g. 8 GB / 128 GB" />
                      </Field>
                      <Field label="Selling price (₹)" htmlFor={`${p}.pricePaise`} required error={err(`${p}.pricePaise`)}>
                        <Input id={`${p}.pricePaise`} inputMode="decimal" value={v.price} onChange={(e) => setVariant(i, { price: e.target.value })} aria-invalid={!!err(`${p}.pricePaise`)} placeholder="14999" />
                      </Field>
                      <Field label="MRP (₹)" htmlFor={`${p}.mrpPaise`} required error={err(`${p}.mrpPaise`)} hint={off > 0 ? `${off}% off shown to customers` : undefined}>
                        <Input id={`${p}.mrpPaise`} inputMode="decimal" value={v.mrp} onChange={(e) => setVariant(i, { mrp: e.target.value })} aria-invalid={!!err(`${p}.mrpPaise`)} placeholder="19999" />
                      </Field>
                      <Field label="Stock (units)" htmlFor={`${p}.stock`} required error={err(`${p}.stock`)}>
                        <Input id={`${p}.stock`} inputMode="numeric" value={v.stock} onChange={(e) => setVariant(i, { stock: e.target.value })} aria-invalid={!!err(`${p}.stock`)} placeholder="25" />
                      </Field>
                      <Field label="Weight (grams)" htmlFor={`${p}.weightGrams`} error={err(`${p}.weightGrams`)} hint="Packed weight for shipping">
                        <Input id={`${p}.weightGrams`} inputMode="numeric" value={v.weight} onChange={(e) => setVariant(i, { weight: e.target.value })} placeholder="500" />
                      </Field>
                    </div>
                  </div>
                );
              })}
              {err('variants') && <p className="text-xs font-medium text-danger-500">{err('variants')}</p>}
            </div>
          </Panel>

          <Panel
            id="sec-specs"
            title="Specifications"
            description="Group specs like “General”, “Display”, “Battery”. Shown as a table on the product page."
            action={
              <Button size="sm" variant="outline" onClick={() => set('specifications', [...d.specifications, emptySpecGroup()])} disabled={d.specifications.length >= 20}>
                <Plus className="size-4" /> Add group
              </Button>
            }
          >
            {d.specifications.length === 0 ? (
              <p className="text-sm text-gray-500">No specifications yet. Add a group to start.</p>
            ) : (
              <div className="space-y-4">
                {d.specifications.map((g, gi) => (
                  <div key={g.key} className="rounded-2xl border border-gray-200 p-4">
                    <div className="mb-3 flex items-center gap-2">
                      <Input aria-label={`Group ${gi + 1} name`} value={g.group} placeholder="Group name, e.g. Display" onChange={(e) => set('specifications', d.specifications.map((x, j) => (j === gi ? { ...x, group: e.target.value } : x)))} />
                      <Button size="icon" variant="ghost" aria-label="Move group up" disabled={gi === 0} onClick={() => set('specifications', moveItem(d.specifications, gi, gi - 1))}>
                        <ArrowUp className="size-4" />
                      </Button>
                      <Button size="icon" variant="ghost" aria-label="Move group down" disabled={gi === d.specifications.length - 1} onClick={() => set('specifications', moveItem(d.specifications, gi, gi + 1))}>
                        <ArrowDown className="size-4" />
                      </Button>
                      <Button size="icon" variant="ghost" aria-label="Remove group" onClick={() => set('specifications', d.specifications.filter((_, j) => j !== gi))}>
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                    <div className="space-y-2">
                      {g.items.map((it, ii) => (
                        <div key={it.key} className="grid grid-cols-[1fr_1.5fr_auto] gap-2">
                          <Input aria-label="Spec label" value={it.label} placeholder="Label, e.g. Screen size" onChange={(e) => set('specifications', d.specifications.map((x, j) => (j === gi ? { ...x, items: x.items.map((y, k) => (k === ii ? { ...y, label: e.target.value } : y)) } : x)))} />
                          <Input aria-label="Spec value" value={it.value} placeholder="Value, e.g. 6.7 inch AMOLED" onChange={(e) => set('specifications', d.specifications.map((x, j) => (j === gi ? { ...x, items: x.items.map((y, k) => (k === ii ? { ...y, value: e.target.value } : y)) } : x)))} />
                          <Button size="icon" variant="ghost" aria-label="Remove row" onClick={() => set('specifications', d.specifications.map((x, j) => (j === gi ? { ...x, items: x.items.filter((_, k) => k !== ii) } : x)))}>
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      ))}
                      <Button size="sm" variant="link" onClick={() => set('specifications', d.specifications.map((x, j) => (j === gi ? { ...x, items: [...x.items, { key: rowKey('i'), label: '', value: '' }] } : x)))}>
                        + Add row
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {err('specifications') && <p className="mt-2 text-xs font-medium text-danger-500">{err('specifications')}</p>}
          </Panel>

          <Panel id="sec-tax" title="Tax & compliance" description="Required on GST invoices and by the Legal Metrology rules. Check rates with your CA.">
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="HSN code" htmlFor="hsnCode" required error={err('hsnCode')} hint="4–8 digits">
                <Input id="hsnCode" inputMode="numeric" value={d.hsnCode} maxLength={8} onChange={(e) => set('hsnCode', e.target.value.replace(/\D/g, ''))} aria-invalid={!!err('hsnCode')} placeholder="8517" />
              </Field>
              <Field label="GST rate" htmlFor="gstRateBps" required error={err('gstRateBps')}>
                <Select id="gstRateBps" value={d.gstRateBps} onChange={(e) => set('gstRateBps', e.target.value)}>
                  {GST_RATE_OPTIONS_BPS.map((b) => (
                    <option key={b} value={String(b)}>
                      {b / 100}%
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Country of origin" htmlFor="countryOfOrigin" required error={err('countryOfOrigin')}>
                <Input id="countryOfOrigin" value={d.countryOfOrigin} maxLength={60} onChange={(e) => set('countryOfOrigin', e.target.value)} />
              </Field>
              <Field label="Warranty" htmlFor="warranty" error={err('warranty')} hint="e.g. 1 year manufacturer warranty">
                <Input id="warranty" value={d.warranty} maxLength={200} onChange={(e) => set('warranty', e.target.value)} />
              </Field>
              <Field label="Manufacturer / packer details" htmlFor="manufacturerDetails" error={err('manufacturerDetails')} className="md:col-span-2" hint="Name and address of the manufacturer, packer or importer">
                <Textarea id="manufacturerDetails" rows={2} value={d.manufacturerDetails} maxLength={500} onChange={(e) => set('manufacturerDetails', e.target.value)} />
              </Field>
            </div>
          </Panel>

          <Panel id="sec-policies" title="Policies">
            <div className="space-y-3">
              <SwitchRow id="isCodAvailable" label="Cash on Delivery available" description="Customers can pay when the order arrives" checked={d.isCodAvailable} onCheckedChange={(v) => set('isCodAvailable', v)} />
              <SwitchRow id="isReturnable" label="Returnable" description="Customers can request a return within the window below" checked={d.isReturnable} onCheckedChange={(v) => set('isReturnable', v)} />
              {d.isReturnable && (
                <Field label="Return window (days)" htmlFor="returnWindowDays" error={err('returnWindowDays')} className="max-w-xs">
                  <Input id="returnWindowDays" inputMode="numeric" value={d.returnWindowDays} onChange={(e) => set('returnWindowDays', e.target.value)} />
                </Field>
              )}
            </div>
          </Panel>

          <Panel id="sec-seo" title="Search & SEO" description="Help customers find this product on RSHUB and on Google.">
            <div className="grid gap-4">
              <Field label="Search keywords" htmlFor="searchKeywords" error={err('searchKeywords')} hint="Words shoppers type, e.g. “5g phone”, “gaming mobile”">
                <ChipInput id="searchKeywords" value={d.searchKeywords} onChange={(v) => set('searchKeywords', v)} max={30} maxLength={60} placeholder="Add a keyword and press Enter" />
              </Field>
              <Field label="Tags" htmlFor="tags" error={err('tags')}>
                <ChipInput id="tags" value={d.tags} onChange={(v) => set('tags', v)} max={20} maxLength={40} placeholder="e.g. festive, bestseller" />
              </Field>
              <Field label="Meta title" htmlFor="metaTitle" error={err('metaTitle')}>
                <Input id="metaTitle" value={d.metaTitle} maxLength={70} onChange={(e) => set('metaTitle', e.target.value)} />
              </Field>
              <div className="-mt-3 text-right">
                <CharCount value={d.metaTitle} max={70} />
              </div>
              <Field label="Meta description" htmlFor="metaDescription" error={err('metaDescription')}>
                <Textarea id="metaDescription" rows={2} value={d.metaDescription} maxLength={170} onChange={(e) => set('metaDescription', e.target.value)} />
              </Field>
              <div className="-mt-3 text-right">
                <CharCount value={d.metaDescription} max={170} />
              </div>
            </div>
          </Panel>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white/95 backdrop-blur lg:left-64">
        <div className="mx-auto flex max-w-6xl items-center justify-end gap-2 px-4 py-3">
          <Button variant="ghost" asChild>
            <Link href="/seller/products">Cancel</Link>
          </Button>
          {(!product || product.status === 'DRAFT' || product.status === 'REJECTED') && (
            <Button variant="outline" loading={saving === 'draft'} disabled={!!saving} onClick={() => void save('draft')}>
              <Archive className="size-4" /> Save draft
            </Button>
          )}
          <Button loading={saving === 'submit'} disabled={!!saving} onClick={() => void save('submit')}>
            <Send className="size-4" /> {product && product.status !== 'DRAFT' && product.status !== 'REJECTED' ? 'Save changes' : 'Submit for review'}
          </Button>
        </div>
      </div>

      <AiAssistDialog
        open={aiOpen}
        onOpenChange={setAiOpen}
        title={d.title}
        categoryName={categoryName}
        brand={brandName}
        features={d.highlights}
        onApply={applyAi}
      />
    </div>
  );
}

// ── AI listing assistant ─────────────────────────────────────────────────────
function AiAssistDialog({
  open,
  onOpenChange,
  title,
  categoryName,
  brand,
  features,
  onApply,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  categoryName?: string;
  brand?: string;
  features: string[];
  onApply: (c: AiProductContent, pick: Record<string, boolean>) => void;
}) {
  const [notes, setNotes] = useState('');
  const [tone, setTone] = useState<'professional' | 'friendly' | 'premium' | 'concise'>('professional');
  const [result, setResult] = useState<AiProductContent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pick, setPick] = useState({ title: false, description: true, highlights: true, specs: true, seo: true });

  const generate = async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await api<AiProductContent>('/ai/product-content', {
        method: 'POST',
        body: {
          title: title.trim(),
          ...(categoryName ? { categoryName } : {}),
          ...(brand ? { brand } : {}),
          ...(features.length ? { features: features.slice(0, 20) } : {}),
          ...(notes.trim() ? { specs: notes.trim().slice(0, 4000) } : {}),
          tone,
        },
      });
      setResult(r);
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 503
          ? 'The AI writer is not available right now (the AI provider is not configured on this server).'
          : e instanceof ApiError && e.status === 429
            ? 'You have used the AI writer a lot recently. Please try again in a few minutes.'
            : errorMessage(e),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title="Write with AI"
      description="Generates a description, highlights, specifications and SEO text from your title. Nothing is saved until you apply and save."
      footer={
        result ? (
          <>
            <Button variant="ghost" onClick={() => setResult(null)}>
              Back
            </Button>
            <Button onClick={() => onApply(result, pick)}>Apply selected</Button>
          </>
        ) : (
          <Button loading={loading} onClick={() => void generate()}>
            <Sparkles className="size-4" /> Generate
          </Button>
        )
      }
    >
      {!result ? (
        <div className="space-y-4">
          <p className="rounded-xl bg-gray-50 px-3 py-2 text-sm text-gray-600">
            <strong className="text-navy-900">{title || 'Untitled product'}</strong>
            {categoryName ? ` · ${categoryName}` : ''}
            {brand ? ` · ${brand}` : ''}
          </p>
          <Field label="Key facts (optional)" htmlFor="ai-notes" hint="Specs, materials, what's in the box — the more facts, the better and more accurate the copy.">
            <Textarea id="ai-notes" rows={5} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. 6.7-inch AMOLED 120Hz, 5000 mAh, 50 MP camera, 2 years software updates…" />
          </Field>
          <Field label="Tone" htmlFor="ai-tone">
            <Select id="ai-tone" value={tone} onChange={(e) => setTone(e.target.value as typeof tone)}>
              <option value="professional">Professional</option>
              <option value="friendly">Friendly</option>
              <option value="premium">Premium</option>
              <option value="concise">Concise</option>
            </Select>
          </Field>
          {error && (
            <p role="alert" className="rounded-xl bg-danger-50 px-3 py-2 text-sm text-danger-500">
              {error}
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-4 text-sm">
          {(
            [
              ['title', 'SEO title', <p key="t">{result.seoTitle}</p>],
              ['description', 'Description', <p key="d" className="whitespace-pre-line">{result.description}</p>],
              ['highlights', 'Highlights', <ul key="h" className="list-inside list-disc">{result.highlights.map((h) => <li key={h}>{h}</li>)}</ul>],
              ['specs', 'Specifications', <div key="s">{result.specifications.map((g) => <p key={g.group}><strong>{g.group}:</strong> {g.items.map((i) => `${i.label} ${i.value}`).join(' · ')}</p>)}</div>],
              ['seo', 'SEO (meta title, description, keywords)', <div key="m"><p>{result.metaTitle}</p><p className="text-gray-500">{result.metaDescription}</p><p className="text-gray-500">{result.searchKeywords.join(', ')}</p></div>],
            ] as const
          ).map(([k, label, body]) => (
            <label key={k} className="flex gap-3 rounded-xl border border-gray-200 p-3">
              <input type="checkbox" className="mt-1 size-4 accent-brand-600" checked={pick[k]} onChange={(e) => setPick((p) => ({ ...p, [k]: e.target.checked }))} />
              <span className="min-w-0">
                <span className="mb-1 block font-semibold text-navy-900">{label}</span>
                <span className="block text-gray-700">{body}</span>
              </span>
            </label>
          ))}
          <p className="text-xs text-gray-500">AI can make mistakes — check facts such as specifications before saving.</p>
        </div>
      )}
    </Dialog>
  );
}
