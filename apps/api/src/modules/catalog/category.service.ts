import { Injectable } from '@nestjs/common';
import { slugify, type CategoryDetail, type CategoryNode } from '@rshub/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { AppException, ErrorCode } from '../../common/errors/app-exception.js';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service.js';
import { CatalogCacheService } from './catalog-cache.service.js';
import type { AdminCategoryView, SitemapEntry } from './catalog.dto.js';
import { CatalogErrorCode, isUniqueViolation } from './catalog.errors.js';
import type { CategoryCreateInput, CategoryPatchInput } from './catalog.schemas.js';
import {
  breadcrumbsFromPath,
  buildCategoryTree,
  childPath,
  flattenTreeOrder,
  MAX_CATEGORY_DEPTH,
  pathIds,
  planReparent,
  subtreeTotals,
} from './category-tree.js';
import { publicProductWhere } from './product-card.js';
import { escapeLike } from './search-text.js';

const TREE_TTL_SECONDS = 600;
const DETAIL_TTL_SECONDS = 600;
const TX_OPTS = { timeout: 20_000, maxWait: 5_000 };

const treeRowSelect = {
  id: true,
  name: true,
  slug: true,
  imageUrl: true,
  parentId: true,
  path: true,
  depth: true,
  sortOrder: true,
  isActive: true,
} as const;

type AdminRow = Awaited<ReturnType<CategoryService['adminRows']>>[number];

/**
 * Category tree: public tree/detail (Redis-cached, invalidated with the whole catalog cache on any change)
 * and admin CRUD. Tree mutations are serialised with a transaction-scoped advisory lock so concurrent
 * re-parenting can never corrupt materialised paths.
 */
@Injectable()
export class CategoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CatalogCacheService,
    private readonly audit: AuditService,
  ) {}

  // ── public ────────────────────────────────────────────────────────────────
  tree(): Promise<CategoryNode[]> {
    return this.cache.remember('categories:tree', TREE_TTL_SECONDS, async () => {
      const [rows, counts] = await Promise.all([this.prisma.category.findMany({ select: treeRowSelect }), this.publicCounts()]);
      return buildCategoryTree(rows, counts);
    });
  }

  async detail(slug: string): Promise<CategoryDetail> {
    return this.cache.remember<CategoryDetail>(`category:${slug}`, DETAIL_TTL_SECONDS, async () => {
      const cat = await this.prisma.category.findUnique({
        where: { slug },
        select: {
          id: true,
          name: true,
          slug: true,
          path: true,
          isActive: true,
          description: true,
          imageUrl: true,
          metaTitle: true,
          metaDescription: true,
          children: {
            where: { isActive: true },
            orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
            select: { id: true, name: true, slug: true, imageUrl: true },
          },
        },
      });
      if (!cat || !cat.isActive) throw AppException.notFound('Category');
      const ancestors = await this.prisma.category.findMany({
        where: { id: { in: pathIds(cat.path) } },
        select: { id: true, name: true, slug: true, isActive: true },
      });
      if (ancestors.some((a) => !a.isActive)) throw AppException.notFound('Category');
      return {
        id: cat.id,
        name: cat.name,
        slug: cat.slug,
        description: cat.description,
        imageUrl: cat.imageUrl,
        metaTitle: cat.metaTitle,
        metaDescription: cat.metaDescription,
        breadcrumbs: breadcrumbsFromPath(cat.path, new Map(ancestors.map((a) => [a.id, a]))),
        children: cat.children,
      };
    });
  }

  /** Active categories whose ancestors are all active (for the web sitemap). */
  async sitemap(): Promise<SitemapEntry[]> {
    const rows = await this.prisma.category.findMany({
      select: { id: true, slug: true, path: true, isActive: true, updatedAt: true },
      orderBy: [{ depth: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }],
    });
    const inactive = new Set(rows.filter((r) => !r.isActive).map((r) => r.id));
    return rows
      .filter((r) => r.isActive && !pathIds(r.path).some((id) => inactive.has(id)))
      .map((r) => ({ slug: r.slug, updatedAt: r.updatedAt.toISOString() }));
  }

  /** Public product counts per (direct) category. */
  private async publicCounts(): Promise<Map<string, number>> {
    const groups = await this.prisma.product.groupBy({ by: ['categoryId'], where: publicProductWhere, _count: { _all: true } });
    return new Map(groups.map((g) => [g.categoryId, g._count._all]));
  }

  // ── admin ─────────────────────────────────────────────────────────────────
  private adminRows(where: { id?: string } = {}) {
    return this.prisma.category.findMany({
      where,
      include: { _count: { select: { products: true, children: true } } },
    });
  }

  async adminList(): Promise<AdminCategoryView[]> {
    const [rows, counts] = await Promise.all([this.adminRows(), this.publicCounts()]);
    const totals = subtreeTotals(rows, counts);
    return flattenTreeOrder(rows).map((r) => toAdminView(r, totals.get(r.id) ?? 0));
  }

  async adminGet(id: string): Promise<AdminCategoryView> {
    const [rows, counts] = await Promise.all([this.adminRows(), this.publicCounts()]);
    const row = rows.find((r) => r.id === id);
    if (!row) throw AppException.notFound('Category');
    return toAdminView(row, subtreeTotals(rows, counts).get(id) ?? 0);
  }

  async create(input: CategoryCreateInput): Promise<AdminCategoryView> {
    const slug = input.slug ?? slugify(input.name);
    if (!slug) throw AppException.badRequest('Enter a slug using letters and digits.', ErrorCode.VALIDATION_FAILED);
    const id = await this.mutate(async (tx) => {
      let parent: { id: string; path: string; depth: number } | null = null;
      if (input.parentId) {
        parent = await tx.category.findUnique({ where: { id: input.parentId }, select: { id: true, path: true, depth: true } });
        if (!parent) throw AppException.badRequest('Parent category not found.', CatalogErrorCode.CATEGORY_INVALID_PARENT);
        if (parent.depth + 1 > MAX_CATEGORY_DEPTH - 1) {
          throw AppException.badRequest(`Categories can be nested at most ${MAX_CATEGORY_DEPTH} levels deep.`, CatalogErrorCode.CATEGORY_INVALID_PARENT);
        }
      }
      await assertSlugFree(tx, slug, null);
      const created = await tx.category.create({
        data: {
          name: input.name,
          slug,
          parentId: parent?.id ?? null,
          depth: parent ? parent.depth + 1 : 0,
          path: '',
          description: input.description ?? null,
          imageUrl: input.imageUrl ?? null,
          gstRateBps: input.gstRateBps,
          hsnCode: input.hsnCode ?? null,
          sortOrder: input.sortOrder,
          isActive: input.isActive,
          metaTitle: input.metaTitle ?? null,
          metaDescription: input.metaDescription ?? null,
        },
        select: { id: true },
      });
      const row = await tx.category.update({ where: { id: created.id }, data: { path: childPath(parent?.path, created.id) } });
      await this.audit.record({ action: 'catalog.category.create', entityType: 'Category', entityId: row.id, after: row }, tx);
      return row.id;
    });
    return this.adminGet(id);
  }

  async update(id: string, input: CategoryPatchInput): Promise<AdminCategoryView> {
    await this.mutate(async (tx) => {
      const cat = await tx.category.findUnique({ where: { id } });
      if (!cat) throw AppException.notFound('Category');
      if (input.slug !== undefined && input.slug !== cat.slug) await assertSlugFree(tx, input.slug, id);

      const data = {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.slug !== undefined ? { slug: input.slug } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
        ...(input.gstRateBps !== undefined ? { gstRateBps: input.gstRateBps } : {}),
        ...(input.hsnCode !== undefined ? { hsnCode: input.hsnCode } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.metaTitle !== undefined ? { metaTitle: input.metaTitle } : {}),
        ...(input.metaDescription !== undefined ? { metaDescription: input.metaDescription } : {}),
      };

      const newParentId = input.parentId === undefined ? cat.parentId : input.parentId;
      if (newParentId !== cat.parentId) {
        const parent = newParentId
          ? await tx.category.findUnique({ where: { id: newParentId }, select: { id: true, path: true, depth: true } })
          : null;
        if (newParentId && !parent) throw AppException.badRequest('Parent category not found.', CatalogErrorCode.CATEGORY_INVALID_PARENT);
        const subtreeLike = `${escapeLike(cat.path)}/%`;
        const deepest = await tx.$queryRaw<{ max: number }[]>`
          SELECT COALESCE(MAX("depth"), 0)::int AS "max" FROM "Category" WHERE "path" = ${cat.path} OR "path" LIKE ${subtreeLike}`;
        const plan = planReparent(cat, parent, deepest[0]?.max ?? cat.depth);
        if (!plan.ok) throw AppException.badRequest(plan.reason, CatalogErrorCode.CATEGORY_INVALID_PARENT);
        await tx.category.update({ where: { id }, data: { parentId: parent?.id ?? null } });
        // rewrite path prefix + depth for the category and its whole subtree
        await tx.$executeRaw`
          UPDATE "Category"
          SET "path" = ${plan.newPath} || substr("path", ${cat.path.length + 1}::int),
              "depth" = "depth" + ${plan.depthDelta}::int,
              "updatedAt" = now()
          WHERE "path" = ${cat.path} OR "path" LIKE ${subtreeLike}`;
      }
      const after = Object.keys(data).length ? await tx.category.update({ where: { id }, data }) : await tx.category.findUniqueOrThrow({ where: { id } });
      await this.audit.record({ action: 'catalog.category.update', entityType: 'Category', entityId: id, before: cat, after }, tx);
    });
    return this.adminGet(id);
  }

  async remove(id: string): Promise<void> {
    await this.mutate(async (tx) => {
      const cat = await tx.category.findUnique({
        where: { id },
        include: { _count: { select: { products: true, children: true, commissionRules: true } } },
      });
      if (!cat) throw AppException.notFound('Category');
      const { products, children, commissionRules } = cat._count;
      if (products > 0 || children > 0 || commissionRules > 0) {
        throw AppException.conflict(
          products > 0
            ? 'This category still has products. Move or delete them first.'
            : children > 0
              ? 'This category has sub-categories. Move or delete them first.'
              : 'This category has commission rules. Remove them first.',
          CatalogErrorCode.CATEGORY_NOT_EMPTY,
          { products, children, commissionRules },
        );
      }
      await tx.category.delete({ where: { id } });
      const { _count, ...before } = cat;
      await this.audit.record({ action: 'catalog.category.delete', entityType: 'Category', entityId: id, before }, tx);
    });
  }

  /** Runs a tree mutation under the category-tree advisory lock, mapping slug races to SLUG_TAKEN. */
  private async mutate<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('catalog:category-tree'))::text AS "locked"`;
        return fn(tx);
      }, TX_OPTS);
      await this.cache.invalidateAll();
      return result;
    } catch (err) {
      if (isUniqueViolation(err, 'slug')) throw slugTaken();
      throw err;
    }
  }
}

function slugTaken() {
  return AppException.conflict('Another category already uses this slug.', CatalogErrorCode.SLUG_TAKEN);
}

async function assertSlugFree(tx: Tx, slug: string, selfId: string | null): Promise<void> {
  const other = await tx.category.findUnique({ where: { slug }, select: { id: true } });
  if (other && other.id !== selfId) throw slugTaken();
}

function toAdminView(r: AdminRow, publicProductCount: number): AdminCategoryView {
  return {
    id: r.id,
    name: r.name,
    slug: r.slug,
    parentId: r.parentId,
    path: r.path,
    depth: r.depth,
    description: r.description,
    imageUrl: r.imageUrl,
    gstRateBps: r.gstRateBps,
    hsnCode: r.hsnCode,
    sortOrder: r.sortOrder,
    isActive: r.isActive,
    metaTitle: r.metaTitle,
    metaDescription: r.metaDescription,
    productCount: r._count.products,
    publicProductCount,
    childCount: r._count.children,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}
