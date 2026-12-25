import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Paginated, ProductStatus, VariantInput } from '@rshub/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { AppException, ErrorCode } from '../../common/errors/app-exception.js';
import { DomainEvents, type DomainEventMap } from '../../common/events/domain-events.js';
import { paginated, skipTake } from '../../common/http/pagination.js';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service.js';
import { StorageService } from '../../common/storage/storage.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { ManagedProductDetail, ManagedProductListItem } from './catalog.dto.js';
import { CatalogErrorCode } from './catalog.errors.js';
import type { AdminProductListQuery, ProductCreateInput, ProductPatchInput, SellerProductListQuery } from './catalog.schemas.js';
import { pathIds } from './category-tree.js';
import { recomputeProductDenorm } from './product-card.js';
import { managedDetailSelect, managedListSelect, toAttributes, toManagedDetail, toManagedListItem, toSpecGroups } from './product-mappers.js';
import {
  contentChanged,
  type ContentSnapshot,
  type ExistingVariant,
  type ImageInput,
  PlanError,
  planVariants,
  productSlug,
  validateImages,
  type VariantPlan,
} from './product-write-plan.js';

const TX_OPTS = { timeout: 30_000, maxWait: 5_000 };

/** Who is acting: a seller (scoped to their store; content edits of live listings need re-review) or an admin. */
export type ProductActor = { kind: 'seller'; sellerId: string; userId: string } | { kind: 'admin'; userId: string };

type ChangeKind = DomainEventMap['product.changed']['change'];

interface StockSet {
  variantId: string;
  sku: string;
  from: number;
  to: number;
}

/**
 * Seller & admin product management: create/update with full variant upsert semantics, moderation,
 * featuring, archiving. Stock of EXISTING variants only ever changes through InventoryService.adjust;
 * the Inventory row of a NEW variant is created here together with its INITIAL log entry.
 */
@Injectable()
export class ProductManageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
    private readonly events: DomainEvents,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
  ) {}

  // ── reads ─────────────────────────────────────────────────────────────────
  async list(scope: { sellerId?: string }, q: SellerProductListQuery & Partial<AdminProductListQuery>): Promise<Paginated<ManagedProductListItem>> {
    const and: Prisma.ProductWhereInput[] = [{ deletedAt: null }];
    if (scope.sellerId) and.push({ sellerId: scope.sellerId });
    if (q.status) and.push({ status: q.status });
    else if (scope.sellerId) and.push({ status: { not: 'ARCHIVED' } });
    if (q.sellerId) and.push({ sellerId: q.sellerId });
    if (q.featured !== undefined) and.push({ isFeatured: q.featured });
    if (q.categoryId) {
      const cat = await this.prisma.category.findUnique({ where: { id: q.categoryId }, select: { path: true } });
      if (!cat) return paginated([], 0, q);
      and.push({ category: { OR: [{ path: cat.path }, { path: { startsWith: `${cat.path}/` } }] } });
    }
    if (q.q) {
      and.push({
        OR: [
          { id: q.q },
          { title: { contains: q.q, mode: 'insensitive' } },
          { slug: { contains: q.q.toLowerCase() } },
          { variants: { some: { sku: { contains: q.q, mode: 'insensitive' } } } },
        ],
      });
    }
    const where: Prisma.ProductWhereInput = { AND: and };
    // the moderation queue is first-in-first-out; everything else shows the latest edits first
    const orderBy: Prisma.ProductOrderByWithRelationInput[] =
      q.status === 'PENDING_REVIEW' ? [{ updatedAt: 'asc' }, { id: 'asc' }] : [{ updatedAt: 'desc' }, { id: 'asc' }];
    const [rows, total] = await Promise.all([
      this.prisma.product.findMany({ where, orderBy, select: managedListSelect, ...skipTake(q) }),
      this.prisma.product.count({ where }),
    ]);
    return paginated(rows.map(toManagedListItem), total, q);
  }

  async get(scope: { sellerId?: string }, id: string): Promise<ManagedProductDetail> {
    const row = await this.prisma.product.findFirst({
      where: { id, deletedAt: null, ...(scope.sellerId ? { sellerId: scope.sellerId } : {}) },
      select: managedDetailSelect,
    });
    if (!row) throw AppException.notFound('Product');
    return toManagedDetail(row);
  }

  // ── create ────────────────────────────────────────────────────────────────
  async create(sellerId: string, actorUserId: string, input: ProductCreateInput): Promise<ManagedProductDetail> {
    const { saveAsDraft, variants, images, ...fields } = input;
    const plan = asAppError(() => planVariants([], variants, { creating: true }));
    asAppError(() => validateImages(images, this.imagePrefixes(), new Set(), new Set(variants.map((v) => v.sku))));
    await this.assertCategory(fields.categoryId);
    if (fields.brandId) await this.assertBrand(fields.brandId);
    await this.assertSkusFree(variants.map((v) => v.sku), null);

    const status: ProductStatus = saveAsDraft ? 'DRAFT' : 'PENDING_REVIEW';
    const created = await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: { ...createFields(fields), sellerId, slug: productSlug(fields.title, slugSuffix()), status },
        select: { id: true, title: true },
      });
      const { skuToId } = await this.applyVariants(tx, product.id, plan, actorUserId);
      await this.replaceImages(tx, product.id, images, skuToId);
      await recomputeProductDenorm(tx, product.id);
      const after = await this.loadDetail(tx, product.id);
      await this.audit.record({ action: 'catalog.product.create', entityType: 'Product', entityId: product.id, after }, tx);
      return product;
    }, TX_OPTS);

    await this.emit(created.id, sellerId, 'created');
    if (status === 'PENDING_REVIEW') await this.notifyModerators(created.id, created.title);
    return this.get({}, created.id);
  }

  // ── update ────────────────────────────────────────────────────────────────
  async update(actor: ProductActor, id: string, input: ProductPatchInput): Promise<ManagedProductDetail> {
    const { variants, images, ...fields } = input;
    const sellerScope = actor.kind === 'seller' ? { sellerId: actor.sellerId } : {};

    const result = await this.prisma.$transaction(async (tx) => {
      // serialise concurrent edits of the same product (variant defaults, SKU renames)
      await tx.$queryRaw`SELECT 1 FROM "Product" WHERE "id" = ${id} FOR UPDATE`;
      const existing = await tx.product.findFirst({ where: { id, deletedAt: null, ...sellerScope }, select: managedDetailSelect });
      if (!existing) throw AppException.notFound('Product');
      if (existing.status === 'ARCHIVED') {
        throw AppException.conflict('This product is archived and can no longer be edited.', CatalogErrorCode.PRODUCT_ARCHIVED);
      }
      const before = toManagedDetail(existing);

      if (fields.categoryId !== undefined && fields.categoryId !== existing.categoryId) await this.assertCategory(fields.categoryId, tx);
      if (fields.brandId && fields.brandId !== existing.brandId) await this.assertBrand(fields.brandId, tx);

      // variants (full upsert semantics when provided)
      const existingVariants: ExistingVariant[] = existing.variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        title: v.title,
        color: v.color,
        colorHex: v.colorHex,
        size: v.size,
        attributes: toAttributes(v.attributes),
        isDefault: v.isDefault,
        isActive: v.isActive,
        stock: v.inventory?.stock ?? 0,
      }));
      const plan = variants ? asAppError(() => planVariants(existingVariants, variants, { creating: false })) : null;
      if (variants) await this.assertSkusFree(variants.map((v) => v.sku), id, tx);
      const finalSkus = new Set(variants ? variants.map((v) => v.sku) : existing.variants.map((v) => v.sku));

      // images (full replacement when provided)
      const beforeImages = before.images.map((i) => ({ url: i.url, alt: i.alt, variantSku: i.variantSku }));
      if (images) asAppError(() => validateImages(images, this.imagePrefixes(), new Set(beforeImages.map((i) => i.url)), finalSkus));
      const afterImages = images ? images.map((i) => ({ url: i.url, alt: i.alt ?? null, variantSku: i.variantSku ?? null })) : beforeImages;

      const beforeContent: ContentSnapshot = {
        title: existing.title,
        description: existing.description,
        highlights: existing.highlights,
        specifications: toSpecGroups(existing.specifications),
        categoryId: existing.categoryId,
        brandId: existing.brandId,
        images: beforeImages,
      };
      const afterContent: ContentSnapshot = {
        title: fields.title ?? existing.title,
        description: fields.description ?? existing.description,
        highlights: fields.highlights ?? existing.highlights,
        specifications: fields.specifications ? toSpecGroups(fields.specifications) : beforeContent.specifications,
        categoryId: fields.categoryId ?? existing.categoryId,
        brandId: fields.brandId === undefined ? existing.brandId : fields.brandId,
        images: afterImages,
      };
      const needsReview = contentChanged(beforeContent, afterContent) || !!plan?.contentChange;
      const backToReview = actor.kind === 'seller' && existing.status === 'ACTIVE' && needsReview;

      await tx.product.update({
        where: { id },
        data: {
          ...patchFields(fields),
          ...(backToReview ? { status: 'PENDING_REVIEW' as const, rejectionReason: null } : {}),
        },
      });

      let stockSets: StockSet[] = [];
      let skuToId = new Map(existing.variants.map((v) => [v.sku, v.id]));
      if (plan) {
        const applied = await this.applyVariants(tx, id, plan, actor.userId);
        skuToId = applied.skuToId;
        stockSets = applied.stockSets;
      }
      if (images && JSON.stringify(afterImages) !== JSON.stringify(beforeImages)) {
        await this.replaceImages(tx, id, images, skuToId);
      }
      await recomputeProductDenorm(tx, id);
      const after = await this.loadDetail(tx, id);
      await this.audit.record({ action: 'catalog.product.update', entityType: 'Product', entityId: id, before, after }, tx);
      return { sellerId: existing.sellerId, title: after.title, stockSets, backToReview };
    }, TX_OPTS);

    // stock of existing variants: only through InventoryService (absolute "set" to the submitted value)
    for (const s of result.stockSets) {
      await this.inventory.adjust(s.variantId, { mode: 'set', value: s.to, note: 'Updated from product edit' }, actor.userId);
      await this.audit.record({
        action: 'catalog.variant.stock_adjust',
        entityType: 'ProductVariant',
        entityId: s.variantId,
        before: { stock: s.from },
        after: { stock: s.to, mode: 'set', sku: s.sku, via: 'product.update' },
      });
    }
    await this.emit(id, result.sellerId, 'updated');
    if (result.backToReview) await this.notifyModerators(id, result.title);
    return this.get({}, id);
  }

  // ── status changes ────────────────────────────────────────────────────────
  /** Seller: DRAFT/REJECTED → PENDING_REVIEW. */
  async submit(sellerId: string, id: string): Promise<ManagedProductDetail> {
    const p = await this.transition({ sellerId }, id, ['DRAFT', 'REJECTED'], 'PENDING_REVIEW', 'catalog.product.submit', { rejectionReason: null });
    await this.emit(id, p.sellerId, 'updated');
    await this.notifyModerators(id, p.title);
    return this.get({}, id);
  }

  /** Seller DELETE / admin archive: soft removal from sale (idempotent). Returns false when already archived. */
  async archive(scope: { sellerId?: string }, id: string): Promise<boolean> {
    const p = await this.prisma.product.findFirst({ where: { id, deletedAt: null, ...scope }, select: { id: true, status: true } });
    if (!p) throw AppException.notFound('Product');
    if (p.status === 'ARCHIVED') return false;
    const changed = await this.transition(scope, id, ['DRAFT', 'PENDING_REVIEW', 'ACTIVE', 'REJECTED'], 'ARCHIVED', 'catalog.product.archive', {
      isFeatured: false,
    });
    await this.emit(id, changed.sellerId, 'archived');
    if (!scope.sellerId) {
      await this.notifications.notifySeller(changed.sellerId, {
        type: 'SELLER',
        title: 'Listing archived',
        body: `"${changed.title}" was archived by the RSHUB catalog team and is no longer for sale.`,
        data: { productId: id, url: `/seller/products/${id}` },
      });
    }
    return true;
  }

  /** Admin: PENDING_REVIEW → ACTIVE (publishedAt set the first time). */
  async approve(id: string): Promise<ManagedProductDetail> {
    const current = await this.prisma.product.findFirst({ where: { id, deletedAt: null }, select: { publishedAt: true } });
    if (!current) throw AppException.notFound('Product');
    const p = await this.transition({}, id, ['PENDING_REVIEW'], 'ACTIVE', 'catalog.product.approve', {
      rejectionReason: null,
      ...(current.publishedAt ? {} : { publishedAt: new Date() }),
    });
    await this.emit(id, p.sellerId, 'approved');
    await this.notifications.notifySeller(p.sellerId, {
      type: 'SELLER',
      title: 'Product approved',
      body: `"${p.title}" is now live on RSHUB.`,
      data: { productId: id, url: `/seller/products/${id}` },
    });
    return this.get({}, id);
  }

  /** Admin: PENDING_REVIEW or ACTIVE → REJECTED with a reason shown to the seller. */
  async reject(id: string, reason: string): Promise<ManagedProductDetail> {
    const p = await this.transition({}, id, ['PENDING_REVIEW', 'ACTIVE'], 'REJECTED', 'catalog.product.reject', {
      rejectionReason: reason,
      isFeatured: false,
    });
    await this.emit(id, p.sellerId, 'rejected');
    await this.notifications.notifySeller(p.sellerId, {
      type: 'SELLER',
      title: 'Product needs changes',
      body: `"${p.title}" was not approved: ${reason}`,
      data: { productId: id, url: `/seller/products/${id}` },
    });
    return this.get({}, id);
  }

  async feature(id: string, isFeatured: boolean): Promise<ManagedProductDetail> {
    const sellerId = await this.prisma.$transaction(async (tx) => {
      const p = await tx.product.findFirst({ where: { id, deletedAt: null }, select: { sellerId: true, status: true, isFeatured: true } });
      if (!p) throw AppException.notFound('Product');
      if (isFeatured && p.status === 'ARCHIVED') {
        throw AppException.conflict('Archived products cannot be featured.', CatalogErrorCode.PRODUCT_ARCHIVED);
      }
      if (p.isFeatured !== isFeatured) {
        await tx.product.update({ where: { id }, data: { isFeatured } });
        await this.audit.record(
          { action: 'catalog.product.feature', entityType: 'Product', entityId: id, before: { isFeatured: p.isFeatured }, after: { isFeatured } },
          tx,
        );
      }
      return p.sellerId;
    });
    await this.emit(id, sellerId, 'updated');
    return this.get({}, id);
  }

  /**
   * Conditional status change (`UPDATE … WHERE status IN from`) so concurrent moderation can't double-apply.
   * 404 when the product is not visible in `scope`, 409 INVALID_STATUS_TRANSITION when its status doesn't allow it.
   */
  private async transition(
    scope: { sellerId?: string },
    id: string,
    from: ProductStatus[],
    to: ProductStatus,
    action: string,
    extra: Prisma.ProductUpdateManyMutationInput = {},
  ): Promise<{ sellerId: string; title: string }> {
    return this.prisma.$transaction(async (tx) => {
      const p = await tx.product.findFirst({
        where: { id, deletedAt: null, ...scope },
        select: { sellerId: true, title: true, status: true, rejectionReason: true, publishedAt: true, isFeatured: true },
      });
      if (!p) throw AppException.notFound('Product');
      const res = await tx.product.updateMany({ where: { id, status: { in: from } }, data: { status: to, ...extra } });
      if (res.count === 0) {
        throw AppException.conflict(`A ${p.status.toLowerCase().replace('_', ' ')} product cannot be moved to ${to.toLowerCase().replace('_', ' ')}.`, ErrorCode.INVALID_STATUS_TRANSITION, {
          from: p.status,
          to,
        });
      }
      const { sellerId, title, ...before } = p;
      await this.audit.record({ action, entityType: 'Product', entityId: id, before, after: { status: to, ...extra } }, tx);
      return { sellerId, title };
    });
  }

  // ── write helpers ─────────────────────────────────────────────────────────
  private async applyVariants(
    tx: Tx,
    productId: string,
    plan: VariantPlan,
    actorUserId: string,
  ): Promise<{ skuToId: Map<string, string>; stockSets: StockSet[] }> {
    const skuToId = new Map<string, string>();
    // at most one default per product (partial unique index): clear first, set the chosen one below
    await tx.productVariant.updateMany({ where: { productId, isDefault: true }, data: { isDefault: false } });
    if (plan.deactivate.length) {
      await tx.productVariant.updateMany({ where: { id: { in: plan.deactivate.map((v) => v.id) } }, data: { isActive: false } });
    }
    // renamed SKUs get a temporary value first so two variants can swap SKUs without a unique clash
    for (const u of plan.updates.filter((x) => x.input.sku !== x.existing.sku)) {
      await tx.productVariant.update({ where: { id: u.id }, data: { sku: `~${u.id}` } });
    }
    for (const u of plan.updates) {
      await tx.productVariant.update({
        where: { id: u.id },
        data: { ...variantFields(u.input), position: u.position, isActive: u.isActive, isDefault: u.isDefault },
      });
      if (u.input.lowStockThreshold !== undefined) {
        await tx.inventory.updateMany({ where: { variantId: u.id }, data: { lowStockThreshold: u.input.lowStockThreshold } });
      }
      skuToId.set(u.input.sku, u.id);
    }
    for (const c of plan.creates) {
      const v = await tx.productVariant.create({
        data: {
          productId,
          ...variantFields(c.input),
          weightGrams: c.input.weightGrams ?? 500,
          position: c.position,
          isActive: c.isActive,
          isDefault: c.isDefault,
          inventory: { create: { stock: c.input.stock, lowStockThreshold: c.input.lowStockThreshold ?? 5 } },
        },
        select: { id: true },
      });
      await tx.inventoryLog.create({
        data: { variantId: v.id, delta: c.input.stock, stockAfter: c.input.stock, reason: 'INITIAL', actorId: actorUserId, note: 'Initial stock' },
      });
      skuToId.set(c.input.sku, v.id);
    }
    const stockSets = plan.updates
      .filter((u) => u.stockChanged)
      .map((u) => ({ variantId: u.id, sku: u.input.sku, from: u.existing.stock, to: u.input.stock }));
    return { skuToId, stockSets };
  }

  private async replaceImages(tx: Tx, productId: string, images: ImageInput[], skuToId: Map<string, string>): Promise<void> {
    await tx.productImage.deleteMany({ where: { productId } });
    await tx.productImage.createMany({
      data: images.map((img, i) => ({
        productId,
        url: img.url,
        alt: img.alt ?? null,
        position: i,
        variantId: img.variantSku ? (skuToId.get(img.variantSku) ?? null) : null,
      })),
    });
  }

  private async loadDetail(tx: Tx, id: string): Promise<ManagedProductDetail> {
    return toManagedDetail(await tx.product.findUniqueOrThrow({ where: { id }, select: managedDetailSelect }));
  }

  /** Product images must be our own uploads (POST /uploads/images?purpose=product). */
  private imagePrefixes(): string[] {
    return [this.storage.publicUrl('product/')];
  }

  /** Category must exist and be active, as must all its ancestors (otherwise it is hidden from the storefront). */
  private async assertCategory(categoryId: string, db: Tx = this.prisma): Promise<void> {
    const cat = await db.category.findUnique({ where: { id: categoryId }, select: { isActive: true, path: true } });
    const ancestors = cat ? pathIds(cat.path).filter((x) => x !== categoryId) : [];
    const inactiveAncestor = ancestors.length ? await db.category.count({ where: { id: { in: ancestors }, isActive: false } }) : 0;
    if (!cat || !cat.isActive || inactiveAncestor > 0) {
      throw AppException.badRequest('Choose an active category.', CatalogErrorCode.INVALID_CATEGORY, { categoryId });
    }
  }

  private async assertBrand(brandId: string, db: Tx = this.prisma): Promise<void> {
    const brand = await db.brand.findUnique({ where: { id: brandId }, select: { isActive: true } });
    if (!brand || !brand.isActive) throw AppException.badRequest('Choose an existing brand.', CatalogErrorCode.INVALID_BRAND, { brandId });
  }

  /** SKUs are globally unique; those already used by ANOTHER product are rejected with the clashing list. */
  private async assertSkusFree(skus: string[], productId: string | null, db: Tx = this.prisma): Promise<void> {
    const taken = await db.productVariant.findMany({
      where: { sku: { in: skus }, ...(productId ? { productId: { not: productId } } : {}) },
      select: { sku: true },
    });
    if (taken.length) {
      throw AppException.conflict('Some SKUs are already used by another product.', CatalogErrorCode.SKU_TAKEN, { skus: taken.map((t) => t.sku) });
    }
  }

  private async emit(productId: string, sellerId: string, change: ChangeKind): Promise<void> {
    await this.events.emit('product.changed', { productId, sellerId, change });
  }

  private async notifyModerators(productId: string, title: string): Promise<void> {
    await this.notifications.notifyAdmins('catalog.moderate', {
      type: 'SYSTEM',
      title: 'Product awaiting review',
      body: `"${title}" was submitted for review.`,
      data: { productId, url: `/admin/products/${productId}` },
    });
  }
}

// ── pure helpers ─────────────────────────────────────────────────────────────
function asAppError<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (err instanceof PlanError) {
      throw AppException.badRequest(err.message, err.kind === 'image' ? CatalogErrorCode.INVALID_IMAGE : CatalogErrorCode.INVALID_VARIANTS, err.details);
    }
    throw err;
  }
}

function slugSuffix(): string {
  return randomBytes(5).readUIntBE(0, 5).toString(36).padStart(8, '0').slice(-8);
}

const emptyToNull = (v: string | null | undefined) => (v === undefined || v === null || v.trim() === '' ? null : v);

function variantFields(v: VariantInput) {
  return {
    sku: v.sku,
    title: emptyToNull(v.title),
    color: emptyToNull(v.color),
    colorHex: emptyToNull(v.colorHex),
    size: emptyToNull(v.size),
    attributes: v.attributes ?? {},
    pricePaise: v.pricePaise,
    mrpPaise: v.mrpPaise,
    ...(v.weightGrams !== undefined ? { weightGrams: v.weightGrams } : {}),
  };
}

type ProductFieldInput = Omit<ProductPatchInput, 'variants' | 'images'>;

function createFields(f: Omit<ProductCreateInput, 'variants' | 'images' | 'saveAsDraft'>) {
  return {
    title: f.title,
    description: f.description,
    categoryId: f.categoryId,
    brandId: f.brandId ?? null,
    highlights: f.highlights,
    specifications: f.specifications as Prisma.InputJsonValue,
    hsnCode: f.hsnCode,
    gstRateBps: f.gstRateBps,
    countryOfOrigin: f.countryOfOrigin,
    manufacturerDetails: f.manufacturerDetails ?? null,
    warranty: f.warranty ?? null,
    isCodAvailable: f.isCodAvailable,
    isReturnable: f.isReturnable,
    returnWindowDays: f.returnWindowDays,
    tags: f.tags,
    searchKeywords: f.searchKeywords,
    metaTitle: f.metaTitle ?? null,
    metaDescription: f.metaDescription ?? null,
  } satisfies Omit<Prisma.ProductUncheckedCreateInput, 'sellerId' | 'slug'>;
}

/** Partial product fields → Prisma update data (undefined = keep, null = clear). */
function patchFields(f: ProductFieldInput): Prisma.ProductUncheckedUpdateInput {
  const data: Prisma.ProductUncheckedUpdateInput = {
    title: f.title,
    description: f.description,
    categoryId: f.categoryId,
    brandId: f.brandId,
    highlights: f.highlights,
    specifications: f.specifications as Prisma.InputJsonValue | undefined,
    hsnCode: f.hsnCode,
    gstRateBps: f.gstRateBps,
    countryOfOrigin: f.countryOfOrigin,
    manufacturerDetails: f.manufacturerDetails,
    warranty: f.warranty,
    isCodAvailable: f.isCodAvailable,
    isReturnable: f.isReturnable,
    returnWindowDays: f.returnWindowDays,
    tags: f.tags,
    searchKeywords: f.searchKeywords,
    metaTitle: f.metaTitle,
    metaDescription: f.metaDescription,
  };
  return Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
}
