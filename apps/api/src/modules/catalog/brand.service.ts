import { Injectable } from '@nestjs/common';
import { slugify, type BrandSummary, type Paginated } from '@rshub/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { AppException, ErrorCode } from '../../common/errors/app-exception.js';
import { paginated, skipTake } from '../../common/http/pagination.js';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { CatalogCacheService } from './catalog-cache.service.js';
import type { AdminBrandView, BrandDetail } from './catalog.dto.js';
import { CatalogErrorCode, isUniqueViolation } from './catalog.errors.js';
import type { AdminBrandListQuery, BrandCreateInput, BrandPatchInput } from './catalog.schemas.js';
import { publicProductWhere } from './product-card.js';

const LIST_TTL_SECONDS = 600;
const TX_OPTS = { timeout: 20_000, maxWait: 5_000 };

const adminInclude = { _count: { select: { products: true } } } satisfies Prisma.BrandInclude;
type AdminBrandRow = Prisma.BrandGetPayload<{ include: typeof adminInclude }>;

/** Brands: public listing/detail (Redis-cached) and admin CRUD. */
@Injectable()
export class BrandService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CatalogCacheService,
    private readonly audit: AuditService,
  ) {}

  // ── public ────────────────────────────────────────────────────────────────
  list(featuredOnly: boolean): Promise<BrandSummary[]> {
    return this.cache.remember(`brands:${featuredOnly ? 'featured' : 'all'}`, LIST_TTL_SECONDS, () =>
      this.prisma.brand.findMany({
        where: { isActive: true, ...(featuredOnly ? { isFeatured: true } : {}) },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, slug: true, logoUrl: true },
      }),
    );
  }

  detail(slug: string): Promise<BrandDetail> {
    return this.cache.remember(`brand:${slug}`, LIST_TTL_SECONDS, async () => {
      const b = await this.prisma.brand.findUnique({ where: { slug } });
      if (!b || !b.isActive) throw AppException.notFound('Brand');
      const productCount = await this.prisma.product.count({ where: { brandId: b.id, ...publicProductWhere } });
      return {
        id: b.id,
        name: b.name,
        slug: b.slug,
        logoUrl: b.logoUrl,
        description: b.description,
        isFeatured: b.isFeatured,
        productCount,
      };
    });
  }

  // ── admin ─────────────────────────────────────────────────────────────────
  async adminList(q: AdminBrandListQuery): Promise<Paginated<AdminBrandView>> {
    const where: Prisma.BrandWhereInput = q.q
      ? { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { slug: { contains: q.q.toLowerCase() } }] }
      : {};
    const [rows, total] = await Promise.all([
      this.prisma.brand.findMany({ where, include: adminInclude, orderBy: [{ name: 'asc' }, { id: 'asc' }], ...skipTake(q) }),
      this.prisma.brand.count({ where }),
    ]);
    return paginated(rows.map(toAdminView), total, q);
  }

  async adminGet(id: string): Promise<AdminBrandView> {
    const row = await this.prisma.brand.findUnique({ where: { id }, include: adminInclude });
    if (!row) throw AppException.notFound('Brand');
    return toAdminView(row);
  }

  async create(input: BrandCreateInput): Promise<AdminBrandView> {
    const slug = input.slug ?? slugify(input.name);
    if (!slug) throw AppException.badRequest('Enter a slug using letters and digits.', ErrorCode.VALIDATION_FAILED);
    const id = await this.mutate(async (tx) => {
      await assertUnique(tx, { name: input.name, slug }, null);
      const row = await tx.brand.create({
        data: {
          name: input.name,
          slug,
          logoUrl: input.logoUrl ?? null,
          description: input.description ?? null,
          isFeatured: input.isFeatured,
          isActive: input.isActive,
        },
      });
      await this.audit.record({ action: 'catalog.brand.create', entityType: 'Brand', entityId: row.id, after: row }, tx);
      return row.id;
    });
    return this.adminGet(id);
  }

  async update(id: string, input: BrandPatchInput): Promise<AdminBrandView> {
    await this.mutate(async (tx) => {
      const before = await tx.brand.findUnique({ where: { id } });
      if (!before) throw AppException.notFound('Brand');
      await assertUnique(tx, { name: input.name, slug: input.slug }, id);
      const after = await tx.brand.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.slug !== undefined ? { slug: input.slug } : {}),
          ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.isFeatured !== undefined ? { isFeatured: input.isFeatured } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });
      if (after.name !== before.name) {
        // touching brandId fires the search-vector trigger so the new brand name becomes searchable
        await tx.$executeRaw`UPDATE "Product" SET "brandId" = "brandId" WHERE "brandId" = ${id}`;
      }
      await this.audit.record({ action: 'catalog.brand.update', entityType: 'Brand', entityId: id, before, after }, tx);
    });
    return this.adminGet(id);
  }

  async remove(id: string): Promise<void> {
    await this.mutate(async (tx) => {
      const row = await tx.brand.findUnique({ where: { id }, include: adminInclude });
      if (!row) throw AppException.notFound('Brand');
      if (row._count.products > 0) {
        throw AppException.conflict('This brand is used by products. Reassign them first.', CatalogErrorCode.BRAND_IN_USE, {
          products: row._count.products,
        });
      }
      await tx.brand.delete({ where: { id } });
      const { _count, ...before } = row;
      await this.audit.record({ action: 'catalog.brand.delete', entityType: 'Brand', entityId: id, before }, tx);
    });
  }

  private async mutate<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      const result = await this.prisma.$transaction(fn, TX_OPTS);
      await this.cache.invalidateAll();
      return result;
    } catch (err) {
      if (isUniqueViolation(err)) throw nameTaken();
      throw err;
    }
  }
}

function nameTaken() {
  return AppException.conflict('Another brand already uses this name or slug.', CatalogErrorCode.SLUG_TAKEN);
}

async function assertUnique(tx: Tx, v: { name?: string; slug?: string }, selfId: string | null): Promise<void> {
  const or: Prisma.BrandWhereInput[] = [];
  if (v.name !== undefined) or.push({ name: { equals: v.name, mode: 'insensitive' } });
  if (v.slug !== undefined) or.push({ slug: v.slug });
  if (or.length === 0) return;
  const clash = await tx.brand.findFirst({ where: { OR: or, ...(selfId ? { id: { not: selfId } } : {}) }, select: { id: true } });
  if (clash) throw nameTaken();
}

function toAdminView(b: AdminBrandRow): AdminBrandView {
  return {
    id: b.id,
    name: b.name,
    slug: b.slug,
    logoUrl: b.logoUrl,
    description: b.description,
    isFeatured: b.isFeatured,
    isActive: b.isActive,
    productCount: b._count.products,
    createdAt: b.createdAt.toISOString(),
    updatedAt: b.updatedAt.toISOString(),
  };
}
